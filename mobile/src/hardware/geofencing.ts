import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

const GEOFENCE_BACKGROUND_TASK = 'APEX_HQ_GEOFENCE_TASK';

// Coordinates for Office HQ (San Francisco Reference)
const HQ_LATITUDE = 37.7749;
const HQ_LONGITUDE = -122.4194;
const GEOFENCE_RADIUS_METERS = 200;

export class GeofenceTracker {
  /**
   * Request system background permissions for GPS location checks.
   */
  async requestPermissions(): Promise<boolean> {
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      console.warn('[Geofence Engine] Foreground location permission denied.');
      return false;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus !== 'granted') {
      console.warn('[Geofence Engine] Background location permission denied.');
      return false;
    }

    return true;
  }

  /**
   * Registers a hardware geofence around office coordinates.
   */
  async registerOfficeGeofence(): Promise<void> {
    const isPermitted = await this.requestPermissions();
    if (!isPermitted) {
      throw new Error('Permission denied: Geofencing requires background location access.');
    }

    // Configure Geofence Parameters
    await Location.startGeofencingAsync(GEOFENCE_BACKGROUND_TASK, [
      {
        identifier: 'APEX_HQ',
        latitude: HQ_LATITUDE,
        longitude: HQ_LONGITUDE,
        radius: GEOFENCE_RADIUS_METERS,
        state: Location.GeofenceState.Inside,
      },
    ]);

    console.log('[Geofence Engine] HQ Geofence registered and armed successfully.');
  }

  /**
   * Retrieves active physical GPS location parameters immediately.
   */
  async getCurrentLocation(): Promise<Location.LocationObject> {
    return Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
  }
}

// =========================================================================
// BACKGROUND TASK DEFINITION
// =========================================================================
TaskManager.defineTask(GEOFENCE_BACKGROUND_TASK, ({ data: { eventType, region }, error }) => {
  if (error) {
    console.error(`[Background Task] Geofence event failed: ${error.message}`);
    return;
  }

  if (eventType === Location.GeofencingEventType.Enter) {
    console.log('[Background Task] Employee entered the workplace boundary. Pre-check successful.');
    // Trigger push notification or pre-hydrate local synchronization database
  } else if (eventType === Location.GeofencingEventType.Exit) {
    console.log('[Background Task] Employee left the workplace boundary.');
  }
});
