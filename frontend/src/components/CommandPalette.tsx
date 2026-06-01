import React, { useState, useEffect, useRef } from 'react';

interface CommandItem {
  id: string;
  title: string;
  category: string;
  shortcut?: string[];
  action: () => void;
}

export const CommandPalette: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const paletteRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Predefined dashboard-wide navigation targets matching Zoho/Odoo depth
  const commands: CommandItem[] = [
    { id: '1', title: 'Process Daily Clock-In', category: 'HRMS & Attendance', shortcut: ['G', 'I'], action: () => console.log('Clock-in action triggered') },
    { id: '2', title: 'Submit Expense Claim', category: 'HRMS & Expenses', shortcut: ['E', 'C'], action: () => console.log('Expense Claim action triggered') },
    { id: '3', title: 'Open Payroll Calculator', category: 'HRMS & Payroll', shortcut: ['P', 'R'], action: () => console.log('Payroll view action triggered') },
    { id: '4', title: 'Create New Lead / Opportunity', category: 'CRM & Pipeline', shortcut: ['C', 'L'], action: () => console.log('CRM creation action triggered') },
    { id: '5', title: 'View Active Gantt Deadlines', category: 'Project Management', shortcut: ['G', 'T'], action: () => console.log('Gantt view action triggered') },
    { id: '6', title: 'Open Ledger & Invoices', category: 'Finance & Accounting', shortcut: ['A', 'L'], action: () => console.log('Ledger action triggered') },
    { id: '7', title: 'System Security Settings & RBAC', category: 'Administration', shortcut: ['S', 'Y'], action: () => console.log('System settings triggered') },
  ];

  // Filter commands dynamically based on search
  const filteredCommands = commands.filter((cmd) =>
    cmd.title.toLowerCase().includes(search.toLowerCase()) ||
    cmd.category.toLowerCase().includes(search.toLowerCase())
  );

  // Keyboard shortcut listener to toggle Command Palette (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Set focus on input upon opening
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Navigate through list using Arrow keys
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredCommands.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].action();
        setIsOpen(false);
      }
    }
  };

  // Close when clicking outside palette card bounds
  const handleClickOutside = (e: MouseEvent) => {
    if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    } else {
      document.removeEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4 bg-slate-950/70 backdrop-blur-sm transition-opacity duration-300">
      <div 
        ref={paletteRef}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90 shadow-2xl backdrop-blur-md transition-all duration-300 transform scale-100"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 border-b border-slate-800">
          <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="w-full h-14 bg-transparent border-0 px-3 py-4 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-0 text-md"
            placeholder="Type a command or search modules..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSelectedIndex(0);
            }}
          />
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-xs text-slate-400 bg-slate-800 border border-slate-700 rounded shadow">ESC</kbd>
        </div>

        {/* Results Stream */}
        <div className="max-h-80 overflow-y-auto px-2 py-3">
          {filteredCommands.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-sm">
              No matching modules or procedures identified.
            </div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const isActive = idx === selectedIndex;
              return (
                <div
                  key={cmd.id}
                  className={`flex items-center justify-between px-4 py-3 rounded-lg cursor-pointer transition-colors duration-150 ${
                    isActive ? 'bg-indigo-600/80 text-white' : 'hover:bg-slate-800/50 text-slate-300'
                  }`}
                  onClick={() => {
                    cmd.action();
                    setIsOpen(false);
                  }}
                >
                  <div className="flex flex-col">
                    <span className={`text-sm font-medium ${isActive ? 'text-white' : 'text-slate-200'}`}>
                      {cmd.title}
                    </span>
                    <span className={`text-xs mt-0.5 ${isActive ? 'text-indigo-200' : 'text-slate-500'}`}>
                      {cmd.category}
                    </span>
                  </div>
                  {cmd.shortcut && (
                    <div className="flex gap-1">
                      {cmd.shortcut.map((char) => (
                        <kbd
                          key={char}
                          className={`px-1.5 py-0.5 text-[10px] rounded font-semibold border ${
                            isActive 
                              ? 'bg-indigo-700 border-indigo-500 text-white' 
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          {char}
                        </kbd>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        
        {/* Universal Footer */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-slate-800 bg-slate-950/40 text-[11px] text-slate-500 font-medium">
          <div className="flex gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
          </div>
          <span>Apex Universal Search Panel</span>
        </div>
      </div>
    </div>
  );
};
