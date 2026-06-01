import React, { useState } from 'react';

interface KanbanTask {
  id: string;
  title: string;
  description: string;
  dealValue: string;
  owner: string;
  priority: 'low' | 'medium' | 'high';
}

interface KanbanColumn {
  id: string;
  title: string;
  color: string;
  tasks: KanbanTask[];
}

export const KanbanBoard: React.FC = () => {
  // Pre-seed mock data matching CRM lead progression
  const [columns, setColumns] = useState<KanbanColumn[]>([
    {
      id: 'new',
      title: 'New Opportunity',
      color: 'bg-blue-500/10 border-blue-500/20 text-blue-400',
      tasks: [
        { id: 'lead-101', title: 'Tesla Fleet Procurement', description: 'Initial inquiry regarding 50 Model 3 deployments.', dealValue: '$180,000', owner: 'Elon M.', priority: 'high' },
        { id: 'lead-102', title: 'SpaceX Mission Integration', description: 'Satellite software telemetry module configurations.', dealValue: '$420,000', owner: 'Gwynne S.', priority: 'medium' },
      ],
    },
    {
      id: 'qualified',
      title: 'Qualified Leads',
      color: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
      tasks: [
        { id: 'lead-201', title: 'Microsoft Azure Partnership', description: 'Enterprise licensing cross-integration negotiations.', dealValue: '$1,200,000', owner: 'Satya N.', priority: 'high' },
      ],
    },
    {
      id: 'proposal',
      title: 'Proposal / Demo',
      color: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
      tasks: [
        { id: 'lead-301', title: 'Apple Silicon Logistics', description: 'Warehouse operations inventory sync pilot.', dealValue: '$750,000', owner: 'Tim C.', priority: 'medium' },
        { id: 'lead-302', title: 'Google Ad Engine Customisation', description: 'Analytics dashboards custom EAV field configurations.', dealValue: '$310,000', owner: 'Sundar P.', priority: 'low' },
      ],
    },
    {
      id: 'negotiation',
      title: 'Negotiation',
      color: 'bg-pink-500/10 border-pink-500/20 text-pink-400',
      tasks: [],
    },
    {
      id: 'won',
      title: 'Closed Won',
      color: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
      tasks: [
        { id: 'lead-501', title: 'Amazon Warehouse Sync', description: 'Complete API integrations deployment successfully delivered.', dealValue: '$890,000', owner: 'Andy J.', priority: 'high' },
      ],
    },
  ]);

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [sourceColumnId, setSourceColumnId] = useState<string | null>(null);

  const handleDragStart = (e: React.DragEvent, taskId: string, colId: string) => {
    setDraggedTaskId(taskId);
    setSourceColumnId(colId);
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); // Required to allow drop events
  };

  const handleDrop = (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    if (!draggedTaskId || !sourceColumnId || sourceColumnId === targetColId) return;

    // Clone and transform structures
    const nextColumns = columns.map((col) => {
      // 1. Remove task from original source column
      if (col.id === sourceColumnId) {
        return {
          ...col,
          tasks: col.tasks.filter((t) => t.id !== draggedTaskId),
        };
      }
      // 2. Add task to target destination column
      if (col.id === targetColId) {
        const movingTask = columns
          .find((c) => c.id === sourceColumnId)
          ?.tasks.find((t) => t.id === draggedTaskId);
        if (movingTask) {
          return {
            ...col,
            tasks: [...col.tasks, movingTask],
          };
        }
      }
      return col;
    });

    setColumns(nextColumns);
    setDraggedTaskId(null);
    setSourceColumnId(null);
  };

  return (
    <div className="w-full bg-slate-950 p-6 rounded-xl border border-slate-800 overflow-hidden shadow-2xl">
      <div className="flex flex-col gap-1 mb-6">
        <h2 className="text-lg font-bold text-slate-100">Enterprise Opportunity Pipeline</h2>
        <p className="text-xs text-slate-500">Drag and drop leads to advance stages and recompute dynamic valuations.</p>
      </div>

      {/* Grid containing Columns */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 overflow-x-auto min-h-[480px]">
        {columns.map((col) => {
          // Dynamic calculation of total deal pool inside active column
          const totalValuation = col.tasks.reduce((acc, curr) => {
            const parsed = parseFloat(curr.dealValue.replace(/[$,]/g, ''));
            return acc + (isNaN(parsed) ? 0 : parsed);
          }, 0);

          return (
            <div
              key={col.id}
              className={`flex flex-col rounded-lg border p-3 min-w-[220px] transition-all duration-200 ${col.color}`}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, col.id)}
            >
              {/* Column Header Panel */}
              <div className="flex items-center justify-between mb-3.5">
                <span className="text-xs font-bold uppercase tracking-wider">{col.title}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 border border-slate-800">
                  {col.tasks.length}
                </span>
              </div>

              {/* Dynamic Value Metrics */}
              <div className="text-[11px] font-semibold text-slate-500 mb-3 border-b border-slate-800 pb-2">
                Valuation: <span className="text-slate-300 font-bold">${totalValuation.toLocaleString()}</span>
              </div>

              {/* Task list container */}
              <div className="flex flex-col gap-2.5 flex-grow">
                {col.tasks.length === 0 ? (
                  <div className="border border-dashed border-slate-900 rounded-lg py-10 text-center text-[10px] text-slate-600 font-medium">
                    Drop leads here
                  </div>
                ) : (
                  col.tasks.map((task) => (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id, col.id)}
                      className="cursor-grab active:cursor-grabbing bg-slate-900 border border-slate-800 rounded-lg p-3 hover:border-indigo-600 hover:shadow-md transition-all duration-150 transform hover:-translate-y-0.5"
                    >
                      {/* Priority Tag */}
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                            task.priority === 'high'
                              ? 'bg-rose-950/40 border border-rose-900/50 text-rose-400'
                              : task.priority === 'medium'
                              ? 'bg-amber-950/40 border border-amber-900/50 text-amber-400'
                              : 'bg-emerald-950/40 border border-emerald-900/50 text-emerald-400'
                          }`}
                        >
                          {task.priority}
                        </span>
                        <span className="text-[10px] font-bold text-slate-200">{task.dealValue}</span>
                      </div>

                      {/* Header Title */}
                      <h4 className="text-xs font-bold text-slate-100 mb-1">{task.title}</h4>
                      <p className="text-[10px] text-slate-500 mb-3 line-clamp-2 leading-relaxed">{task.description}</p>

                      {/* Assigned Metadata */}
                      <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-[9px] text-slate-500 font-semibold">
                        <span>Owner: {task.owner}</span>
                        <span className="text-[8px] bg-slate-950 border border-slate-800 px-1 rounded">CRM</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
