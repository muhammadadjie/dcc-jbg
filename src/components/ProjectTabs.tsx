import React from 'react';
import {
  Boxes,
  Truck,
  ShoppingBag,
  FileSpreadsheet,
  CheckCircle2,
  Layers,
  Sparkles
} from 'lucide-react';
import { ProjectType } from '../types';

interface ProjectTabsProps {
  currentProject: ProjectType;
  onSelectProject: (p: ProjectType) => void;
}

export const ProjectTabs: React.FC<ProjectTabsProps> = ({
  currentProject,
  onSelectProject,
}) => {
  const projects = [
    {
      id: 'msltc_v5' as ProjectType,
      title: 'DCC MSLTC v5 & SLoc',
      subtitle: 'Mainlist Opname SKU Hub lu',
      icon: Boxes,
      badge: 'Mesin Utama',
      badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    },
    {
      id: 'dcc_asset' as ProjectType,
      title: 'DCC Asset Hub',
      subtitle: 'Trolley, PDA Scanner, Freezer (Real DB)',
      icon: Truck,
      badge: 'Asset Real',
      badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    },
    {
      id: 'dcc_basket' as ProjectType,
      title: 'DCC Basket Hub',
      subtitle: 'Keranjang Halal vs Non-Halal',
      icon: ShoppingBag,
      badge: 'Halal Ketat',
      badgeColor: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    },
    {
      id: 'cleansing_ddn' as ProjectType,
      title: 'Cleansing DDN',
      subtitle: 'Beresin Selisih DO & Farming',
      icon: FileSpreadsheet,
      badge: 'DO & PO Clean',
      badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    },
  ];

  return (
    <div className="bg-slate-900/60 backdrop-blur border border-slate-800 rounded-2xl p-2 mb-4">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {projects.map((proj) => {
          const Icon = proj.icon;
          const isActive = currentProject === proj.id;

          return (
            <button
              key={proj.id}
              onClick={() => onSelectProject(proj.id)}
              className={`flex-1 min-w-[200px] p-2.5 rounded-xl text-left transition-all border flex items-center gap-3 cursor-pointer ${
                isActive
                  ? 'bg-blue-600/20 border-blue-500 text-white shadow-sm'
                  : 'bg-slate-800/40 border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isActive ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs truncate block">{proj.title}</span>
                  <span
                    className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border ${proj.badgeColor}`}
                  >
                    {proj.badge}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 truncate block mt-0.5">
                  {proj.subtitle}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
