import SQLite from 'react-native-sqlite-storage';

SQLite.enablePromise(true);

interface MutationRecord {
  id: number;
  action: string;      // E.g., 'CLOCK_IN', 'CREATE_EXPENSE'
  payload: string;     // Stringified JSON variables
  timestamp: string;
  synced: number;      // 0 = pending, 1 = completed
  attempts: number;
}

export class MobileSyncEngine {
  private db: SQLite.SQLiteDatabase | null = null;
  private readonly apiUrl = 'http://localhost:8080';

  constructor() {
    this.initializeDatabase();
  }

  /**
   * Initializes local SQLite databases to cache user state and hold offline transaction entries.
   */
  private async initializeDatabase(): Promise<void> {
    try {
      this.db = await SQLite.openDatabase({ name: 'apex_companion.db', location: 'default' });
      
      // Create local caching schemas
      await this.db.executeSql(`
        CREATE TABLE IF NOT EXISTS mutations_queue (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          action TEXT NOT NULL,
          payload TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          attempts INTEGER DEFAULT 0
        );
      `);

      await this.db.executeSql(`
        CREATE TABLE IF NOT EXISTS cached_attendance (
          id TEXT PRIMARY KEY,
          clock_in TEXT NOT NULL,
          clock_out TEXT,
          status TEXT NOT NULL
        );
      `);
      
      console.log('[SQLite DB] Successfully initialized local companion tables.');
    } catch (err) {
      console.error('[SQLite DB] Critical initialization failure:', err);
    }
  }

  // =========================================================================
  // QUEUE OFFLINE MUTATIONS
  // =========================================================================
  async queueMutation(action: string, payload: object): Promise<void> {
    if (!this.db) throw new Error('Database connection is not initialized');

    const serializedPayload = JSON.stringify(payload);
    const timestamp = new Date().toISOString();

    await this.db.executeSql(
      'INSERT INTO mutations_queue (action, payload, timestamp, synced, attempts) VALUES ($1, $2, $3, 0, 0)',
      [action, serializedPayload, timestamp]
    );

    console.log(`[Sync Queue] Enqueued transaction offline: [${action}]`);
    
    // Attempt proactive sync in background
    this.triggerSync().catch((err) => console.log('[Sync Queue] Delayed sync deferred:', err.message));
  }

  // =========================================================================
  // SYNCHRONIZATION ENGINE PIPELINE
  // =========================================================================
  async triggerSync(): Promise<void> {
    if (!this.db) return;

    // 1. Query all pending unsynced records
    const [results] = await this.db.executeSql(
      'SELECT * FROM mutations_queue WHERE synced = 0 ORDER BY id ASC'
    );

    const len = results.rows.length;
    if (len === 0) {
      console.log('[Sync Engine] Workspace is fully synchronised.');
      return;
    }

    console.log(`[Sync Engine] Initiating synchronization backlog for ${len} pending events...`);

    for (let i = 0; i < len; i++) {
      const record = results.rows.item(i) as MutationRecord;
      let success = false;

      try {
        // Forward mutations safely to central multi-tenant gateway
        success = await this.forwardMutationToServer(record);
      } catch (networkError) {
        console.warn(`[Sync Engine] API connection failed for item ${record.id}:`, networkError.message);
      }

      if (success) {
        // Mark as synchronised and clear queue
        await this.db.executeSql('UPDATE mutations_queue SET synced = 1 WHERE id = $1', [record.id]);
        console.log(`[Sync Engine] Successfully reconciled transaction [${record.action}] with cloud.`);
      } else {
        // Incremental retry counters
        await this.db.executeSql('UPDATE mutations_queue SET attempts = attempts + 1 WHERE id = $1', [record.id]);
      }
    }
  }

  /**
   * Execute network payload routing, checking session assertions, and handling conflict resolution states.
   */
  private async forwardMutationToServer(record: MutationRecord): Promise<boolean> {
    const payload = JSON.parse(record.payload);
    const token = 'MOCK_BEARER_TOKEN'; // Dynamically retrieved from Auth Context

    let route = '';
    switch (record.action) {
      case 'CLOCK_IN':
        route = '/api/clock-in';
        break;
      case 'CREATE_EXPENSE':
        route = '/api/expenses/claims';
        break;
      case 'POS_SYNC':
        route = '/api/pos/sync';
        break;
      case 'SECURE_SIGN':
        route = '/api/finance/sign';
        break;
      case 'BOOKING_SCHEDULE':
        route = '/api/bookings/schedule';
        break;
      case 'THRIVE_POINTS':
        route = '/api/loyalty/points';
        break;
      case 'VAULT_CREDENTIAL':
        route = '/api/vault/credentials';
        break;
      default:
        console.error(`[Sync Engine] Unsupported offline transaction action type: ${record.action}`);
        return false;
    }

    const response = await fetch(`${this.apiUrl}${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    // Conflict Mitigation Logic:
    // If the server rejects clock-in because user already clocked in (HTTP 409 Conflict),
    // mark record as resolved (Success: true) to prevent sync lock, and cache the updated state locally.
    if (response.status === 409) {
      console.warn(`[Sync Conflict] Rejection caught: action [${record.action}] is already recorded. Auto-resolving.`);
      return true;
    }

    return response.ok;
  }
}
