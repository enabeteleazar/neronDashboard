import { Activity, Bell, Bot, Cpu, Database, MessageSquare, Mic, Printer, Server, RotateCw, Settings, Sun, Target, Terminal, Users } from 'lucide-react';
import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CommandBar } from './components/CommandBar';
import { FloatingWindow } from './components/FloatingWindow';
// Charge three.js/@pixiv/three-vrm/r3f a l'execution seulement : ces
// dependances pesaient a elles seules ~1,1 Mo du bundle principal.
const NeronFace = lazy(() =>
  import('./features/face/NeronFace').then((m) => ({ default: m.NeronFace })),
);

/* Le fichier avatar (public/neron-avatar.vrm) peut etre absent : sans ce
   filet, l erreur de chargement du modele fait planter toute l interface
   (ecran noir constate le 26/12/2026). Repli : orbe lumineux. */
class FaceBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="brand-orb" style={{ width: 180, height: 180 }} />;
    return this.props.children;
  }
}

export type OrbState = 'idle' | 'thinking' | 'working' | 'alert';
import { ConversationPanel } from './features/conversation';
import { HomelabPanel } from './features/homelab';
import { PrintPanel } from './features/print';
import { DoctorPanel } from './features/doctor';
import { AgentsPanel } from './features/agents';
import { MemoryPanel } from './features/memory';
import { SelfModelPanel } from './features/selfmodel';
import { SystemPanel } from './features/system';
import { WikipediaPanel, type WikipediaData } from './features/wikipedia/WikipediaPanel';
import { useNeronEvents } from './hooks/useNeronEvents';
import { useNeron } from './hooks/useNeron';
import {
  getHealth,
  getHomelabData,
  getSelfModel,
  getAgents,
  resourcesFromSelfModel,
  homelabFromSelfModel,
  printFromSelfModel,
  doctorFromSelfModel,
  systemdFromSelfModel,
  type HomelabData,
  type PrintData,
  type DoctorData,
  type AgentsData,
  type NeronHealth,
  type SystemdData,
  type SystemResources,
} from './lib/neronApi';

type WindowId = 'conversation' | 'dashboard' | 'homelab' | 'print' | 'doctor' | 'agents' | 'goals' | 'memory' | 'wikipedia' | 'instagram' | 'internet' | 'x' | 'facebook' | 'youtube';

type WindowRuntimeState = {
  x: number;
  y: number;
  width: number;
  minimized: boolean;
  pinned: boolean;
  z: number;
};

type Box = Omit<WindowRuntimeState, 'z' | 'minimized' | 'pinned'>;

/* Mise en page d'origine, pensee pour un grand ecran. */
const rawLayout: Record<WindowId, Box> = {
  conversation: { x: 270, y: 110, width: 430 },
  dashboard: { x: 980, y: 110, width: 470 },
  homelab: { x: 260, y: 585, width: 430 },
  print: { x: 260, y: 585, width: 430 },
  doctor: { x: 260, y: 585, width: 430 },
  agents: { x: 260, y: 585, width: 430 },
  goals: { x: 760, y: 560, width: 370 },
  memory: { x: 380, y: 120, width: 820 },
  wikipedia: { x: 940, y: 100, width: 460 },
  internet: { x: 940, y: 100, width: 460 },
  facebook: { x: 1420, y: 100, width: 460 },
  instagram: { x: 1420, y: 320, width: 460 },
  x: { x: 1420, y: 540, width: 460 },
  youtube: { x: 1420, y: 760, width: 460 },
};

/* Ramene la mise en page dans le viewport reel : sans ca, les fenetres
   posees a x:1420 s'ouvrent hors champ sur un ecran de 1280. */
const GAP = 16;
const TOP = 96;

/* Doit suivre les largeurs de .sidebar definies par les @media de global.css,
   sinon x/width sont calcules pour une sidebar plus large que celle reellement
   affichee et les fenetres se positionnent hors du viewport sur mobile. */
function sidebarWidthFor(vw: number): number {
  if (vw <= 640) return 60;
  if (vw <= 1100) return 186;
  return 220;
}

function clampLayout(src: Record<WindowId, Box>): Record<WindowId, Box> {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const sidebarW = sidebarWidthFor(vw);
  const out = {} as Record<WindowId, Box>;
  (Object.keys(src) as WindowId[]).forEach((id) => {
    const b = src[id];
    const width = Math.max(200, Math.min(b.width, vw - sidebarW - GAP * 2));
    const maxX = Math.max(sidebarW + GAP, vw - width - GAP);
    const x = Math.min(Math.max(b.x, sidebarW + GAP), maxX);
    const y = Math.min(Math.max(b.y, TOP), Math.max(TOP, vh - 220));
    out[id] = { ...b, x, y, width };
  });
  return out;
}

const initialLayout: Record<WindowId, Box> = clampLayout(rawLayout);

const titles: Record<WindowId, string> = {
  conversation: 'Conversation',
  dashboard: 'Système',
  homelab: 'Homelab',
  print: 'Impression',
  doctor: 'Doctor',
  agents: 'Agents',
  goals: 'Goals',
  memory: 'Mémoire',
  wikipedia: 'Wikipédia',
  instagram: 'Instagram',
  internet: 'Internet',
  x: 'X',
  facebook: 'Facebook',
  youtube: 'YouTube',
};

type NavItem = { id: string; label: string; icon: typeof Settings; target: WindowId | null };

/* 5 boutons principaux en bas (mobile) ; le reste vit dans le menu
   Paramètres qui se déplie depuis le bouton (demande 26/12/2026). */
const nav: NavItem[] = [
  { id: 'conversation', label: 'Conversation', icon: MessageSquare, target: 'conversation' },
  { id: 'memory', label: 'Mémoire', icon: Database, target: 'memory' },
  { id: 'system', label: 'Système', icon: Cpu, target: 'dashboard' },
  { id: 'settings', label: 'Paramètres', icon: Settings, target: null },
];

const settingsNav: NavItem[] = [
  { id: 'goals', label: 'Goals', icon: Target, target: 'goals' },
  { id: 'agents', label: 'Agents', icon: Users, target: 'agents' },
  { id: 'homelab', label: 'Homelab', icon: Server, target: 'homelab' },
  { id: 'print', label: 'Impression', icon: Printer, target: 'print' },
];

type SystemProps = {
  health: NeronHealth | null;
  healthError: boolean;
  systemd: SystemdData | null;
};

type ConversationProps = {
  messages: import('./lib/neronApi').ChatMessage[];
  status: import('./lib/neronApi').ConnectionStatus;
  isStreaming: boolean;
  isThinking: boolean;
  clear: () => void;
};

type HomelabProps = {
  resources: SystemResources | null;
  homelab: HomelabData | null;
  onSlotSaved: () => void;
};

type PrintProps = {
  print: PrintData | null;
};

type DoctorProps = {
  doctor: DoctorData | null;
};

type AgentsProps = {
  agentsData: AgentsData | null;
  onStatusChanged: () => void;
};

function renderPanel(
  id: WindowId,
  orbState: OrbState,
  setOrbState: (s: OrbState) => void,
  system: SystemProps,
  homelab: HomelabProps,
  print: PrintProps,
  doctor: DoctorProps,
  agents: AgentsProps,
  wikipedia: WikipediaData,
  conversation: ConversationProps,
  instagram: WikipediaData,
  internet: WikipediaData,
  xData: WikipediaData,
  facebookData: WikipediaData,
  youtubeData: WikipediaData,
) {
  switch (id) {
    case 'dashboard': return <SystemPanel {...system} />;
    case 'homelab': return <HomelabPanel {...homelab} />;
    case 'print': return <PrintPanel {...print} />;
    case 'doctor': return <DoctorPanel {...doctor} />;
    case 'agents': return <AgentsPanel {...agents} />;
    case 'goals': return <SelfModelPanel />;
    case 'memory': return <MemoryPanel />;
    case 'wikipedia': return <WikipediaPanel data={wikipedia} />;
    case 'instagram': return <WikipediaPanel data={instagram} />;
    case 'internet': return <WikipediaPanel data={internet} />;
    case 'x': return <WikipediaPanel data={xData} />;
    case 'facebook': return <WikipediaPanel data={facebookData} />;
    case 'youtube': return <WikipediaPanel data={youtubeData} />;
    default: return <ConversationPanel setOrbState={setOrbState} {...conversation} />;
  }
}

function buildInitialWindows(): Record<WindowId, WindowRuntimeState> {
  const entries = Object.entries(initialLayout) as [WindowId, typeof initialLayout[WindowId]][];
  return Object.fromEntries(
    entries.map(([id, layout], index) => [
      id,
      { ...layout, minimized: false, pinned: false, z: 10 + index },
    ]),
  ) as Record<WindowId, WindowRuntimeState>;
}

export function NeronConsole() {
  const [openWindows, setOpenWindows] = useState<WindowId[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const [thumbStyle, setThumbStyle] = useState<{ transform: string; width: number; opacity: number }>({ transform: 'translateX(0)', width: 0, opacity: 0 });
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      const active = nav.querySelector<HTMLElement>('.nav-item.active');
      if (!active) { setThumbStyle((s) => ({ ...s, opacity: 0 })); return; }
      setThumbStyle({ transform: `translateX(${active.offsetLeft}px)`, width: active.offsetWidth, opacity: 1 });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [openWindows, settingsOpen]);
  const [windows, setWindows] = useState<Record<WindowId, WindowRuntimeState>>(buildInitialWindows);
  const [topZ, setTopZ] = useState(20);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('fr-FR'));

  const [health, setHealth] = useState<NeronHealth | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [systemd, setSystemd] = useState<SystemdData | null>(null);
  const [resources, setResources] = useState<SystemResources | null>(null);
  const [homelab, setHomelab] = useState<HomelabData | null>(null);
  const [printData, setPrintData] = useState<PrintData | null>(null);
  const [doctorData, setDoctorData] = useState<DoctorData | null>(null);
  const [agentsData, setAgentsData] = useState<AgentsData | null>(null);
  const [wikipedia, setWikipedia] = useState<WikipediaData>(null);
  const [instagram, setInstagram] = useState<WikipediaData>(null);
  const [internet, setInternet] = useState<WikipediaData>(null);
  const [xData, setXData] = useState<WikipediaData>(null);
  const [facebookData, setFacebookData] = useState<WikipediaData>(null);
  const [youtubeData, setYoutubeData] = useState<WikipediaData>(null);
  const prevStatuses = useRef<Record<string, string>>({});
  const wasResourceAlert = useRef(false);
  const openWindowRef = useRef<(id: WindowId) => void>(() => {});
  const closeWindowRef = useRef<(id: WindowId) => void>(() => {});
  const inactivityTimerRef = useRef<number | null>(null);

  const lastEvent = useNeronEvents();
  const {
    messages, status, isStreaming, isThinking, isPresent, send, clear,
    voiceState, voiceTranscript, voiceError, voiceToggle, voiceStart, voiceStop, voiceCancel,
  } = useNeron();

  const visibleWindows = useMemo(
    () => openWindows.map((id) => ({ id, ...windows[id] })),
    [openWindows, windows],
  );

  function openWindow(id: WindowId) {
    /* Mobile : une seule page ouverte a la fois (demande 26/12/2026). */
    const mobile = window.matchMedia('(max-width: 640px), (pointer: coarse) and (max-width: 1100px)').matches;
    setOpenWindows((current) => (mobile ? [id] : current.includes(id) ? current : [...current, id]));
    setWindows((current) => ({ ...current, [id]: { ...current[id], minimized: false } }));
    bringToFront(id);
    setOrbState('working');
    window.setTimeout(() => setOrbState('idle'), 1400);
  }

  useEffect(() => {
    openWindowRef.current = openWindow;
    closeWindowRef.current = closeWindow;
  });

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.event === 'memory.wikipedia_fallback') {
      const data = lastEvent.data as Record<string, unknown>;
      const payload = {
        query: (data.query as string) ?? '',
        title: (data.title as string) ?? null,
        url: (data.url as string) ?? null,
        summary: (data.summary as string) ?? null,
        image_url: (data.image_url as string) ?? null,
      };
      if (data.source === 'instagram') {
        setInstagram(payload);
        openWindowRef.current('instagram');
      } else if (data.source === 'web') {
        setInternet(payload);
        closeWindowRef.current('wikipedia');
        openWindowRef.current('internet');
      } else if (data.source === 'x') {
        setXData(payload);
        openWindowRef.current('x');
      } else if (data.source === 'facebook') {
        setFacebookData(payload);
        openWindowRef.current('facebook');
      } else if (data.source === 'youtube') {
        setYoutubeData(payload);
        openWindowRef.current('youtube');
      } else {
        setWikipedia(payload);
        closeWindowRef.current('internet');
        openWindowRef.current('wikipedia');
      }
    }
  }, [lastEvent]);

  useEffect(() => {
    let cancelled = false;

    function poll() {
      getHealth()
        .then((data) => { if (!cancelled) { setHealth(data); setHealthError(false); } })
        .catch(() => { if (!cancelled) setHealthError(true); });

      // Une seule lecture de /self-model par cycle : resources, homelab, print,
      // doctor et systemd en derivent tous (5 requetes identiques auparavant).
      getSelfModel()
        .then((selfModel) => {
          if (cancelled) return;

          const resourcesData = resourcesFromSelfModel(selfModel);
          setResources(resourcesData);
          const isAlert = [resourcesData.cpu_pct, resourcesData.ram_pct, resourcesData.disk_pct]
            .some((v) => v != null && v >= 90);
          if (isAlert && !wasResourceAlert.current) openWindowRef.current('homelab');
          wasResourceAlert.current = isAlert;

          setHomelab(homelabFromSelfModel(selfModel));
          setPrintData(printFromSelfModel(selfModel));
          setDoctorData(doctorFromSelfModel(selfModel));

          const systemdData = systemdFromSelfModel(selfModel);
          const units = systemdData.units ?? [];
          const nextStatuses: Record<string, string> = {};
          let changed = false;
          for (const unit of units) {
            nextStatuses[unit.key] = unit.active_state;
            if (unit.group !== 'applicatif') continue;
            const prev = prevStatuses.current[unit.key];
            const bad = unit.active_state === 'failed' || unit.active_state === 'inactive';
            if (prev !== undefined && prev !== unit.active_state && bad) changed = true;
          }
          prevStatuses.current = nextStatuses;
          setSystemd(systemdData);
          if (changed) openWindowRef.current('dashboard');
        })
        .catch(() => { if (!cancelled) setSystemd(null); });

      getAgents().then((data) => {
        if (cancelled) return;
        setAgentsData(data);
      });
    }

    poll();
    const id = window.setInterval(poll, 2000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  function resetInactivityTimer() {
    if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = window.setTimeout(() => {
      setOpenWindows((current) => current.filter((id) => windows[id]?.pinned));
    }, 60000);
  }

  function closeWindow(id: WindowId) {
    setOpenWindows((current) => current.filter((windowId) => windowId !== id));
  }

  function bringToFront(id: WindowId) {
    resetInactivityTimer();
    setTopZ((z) => {
      const nextZ = z + 1;
      setWindows((current) => ({ ...current, [id]: { ...current[id], z: nextZ } }));
      return nextZ;
    });
  }

  function moveWindow(id: WindowId, x: number, y: number) {
    resetInactivityTimer();
    setWindows((current) => ({ ...current, [id]: { ...current[id], x, y } }));
  }

  function toggleMinimize(id: WindowId) {
    setWindows((current) => ({ ...current, [id]: { ...current[id], minimized: !current[id].minimized } }));
  }

  function togglePin(id: WindowId) {
    setWindows((current) => ({ ...current, [id]: { ...current[id], pinned: !current[id].pinned } }));
  }

  function handleCommand(command: string) {
    resetInactivityTimer();
    const text = command.toLowerCase();
    if (text.includes('système') || text.includes('status') || text.includes('dashboard')) return openWindow('dashboard');
    if (text.includes('homelab') || text.includes('serveur')) return openWindow('homelab');
    if (text.includes('goal') || text.includes('objectif')) return openWindow('goals');
    if (text.includes('mémoire') || text.includes('memory')) return openWindow('memory');
    closeWindow('wikipedia');
    closeWindow('internet');
    closeWindow('instagram');
    closeWindow('x');
    closeWindow('facebook');
    closeWindow('youtube');
    openWindow('conversation');
    send(command);
  }

  useEffect(() => {
    const t = window.setInterval(() => setClock(new Date().toLocaleTimeString('fr-FR')), 1000);
    return () => window.clearInterval(t);
  }, []);

  const cpu = Math.round(resources?.cpu_pct ?? 0);
  const ram = Math.round(resources?.ram_pct ?? 0);
  const disk = Math.round(resources?.disk_pct ?? 0);
  const activity = Math.round((cpu + ram + disk) / 3);
  const online = !healthError && status === 'connected';

  return (
    <main className="console-shell">
      <aside className="sidebar" ref={navRef}>
        <span className="nav-thumb" style={thumbStyle} aria-hidden="true" />
        <div className="brand">
          <div className="brand-orb" />
          <div>
            <strong>NéronOS</strong>
            <small>Home Lab Assistant</small>
          </div>
        </div>

        <nav>
          {nav.map((item) => {
            const Icon = item.icon;
            const isSettings = item.id === 'settings';
            const active = isSettings
              ? settingsOpen || settingsNav.some((s) => s.target !== null && openWindows.includes(s.target))
              : item.target !== null && openWindows.includes(item.target);
            return (
              <button
                key={item.id}
                aria-expanded={isSettings ? settingsOpen : undefined} aria-label={item.label} title={item.label}
                className={(active ? 'nav-item active' : 'nav-item')}
                onClick={() => {
                  if (isSettings) { setSettingsOpen((v) => !v); return; }
                  setSettingsOpen(false);
                  if (item.target) { if (active) closeWindow(item.target); else openWindow(item.target); }
                  else setOpenWindows([]);
                }}
              >
                <Icon size={17} /> <span className="nav-label">{item.label}</span>
              </button>
            );
          })}
          {settingsOpen && (
            <div className="settings-menu" role="menu">
              <button
                role="menuitem"
                className="settings-item settings-reload"
                onClick={() => window.location.reload()}
              >
                <RotateCw size={20} /> Recharger la page
              </button>
              {settingsNav.map((item) => {
                const Icon = item.icon;
                const active = item.target !== null && openWindows.includes(item.target);
                return (
                  <button
                    key={item.id}
                    role="menuitem"
                    className={active ? 'settings-item active' : 'settings-item'}
                    onClick={() => {
                      setSettingsOpen(false);
                      if (item.target) { if (active) closeWindow(item.target); else openWindow(item.target); }
                    }}
                  >
                    <Icon size={20} /> {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* espace vide reserve : l'avatar vient s'y poser en buste */}
        <div className="face-slot" />

        <div className="sidebar-metrics">
          <div className="metric-line"><span>Activité système</span><b>{activity}%</b></div>
          <div className="metric-bar"><i style={{ width: activity + '%' }} /></div>
          <div className="metric-line"><span>Charge CPU</span><b>{cpu}%</b></div>
          <div className="metric-bar"><i style={{ width: cpu + '%' }} /></div>
          <div className="metric-line"><span>Mémoire</span><b>{ram}%</b></div>
          <div className="metric-bar"><i style={{ width: ram + '%' }} /></div>
          <div className="metric-line"><span>Disque</span><b>{disk}%</b></div>
          <div className="metric-bar"><i style={{ width: disk + '%' }} /></div>
        </div>


        <div className="sidebar-footer">
{/*
          <button title="Terminal"><Terminal size={16} /></button>
          <button title="Thème"><Sun size={16} /></button>
*/}
        </div>

      </aside>

      <header className="topbar">
        <div className="wordmark-block">
          <span className={online ? 'pill' : 'pill pill-off'}>● {online ? 'Online' : 'Offline'}</span>
        </div>
{/*
        <div className="top-actions">
          <span className="clock">{clock}</span>
          <span className={online ? 'pill' : 'pill pill-off'}>● {online ? 'Online' : 'Offline'}</span>
          <button title="Notifications"><Bell size={17} /></button>
          <button title="Paramètres"><Settings size={17} /></button>
        </div>
*/}
      </header>

      <div className={'orb-zone orb-' + orbState}>
        <div className="orb-stage">
          <FaceBoundary>
            <Suspense fallback={null}>
              <NeronFace state={orbState} bust present={isPresent} />
            </Suspense>
          </FaceBoundary>
        </div>
      </div>

      {visibleWindows.map((win) => (
        <FloatingWindow
          key={win.id}
          title={titles[win.id]}
          x={win.x}
          y={win.y}
          width={win.width}
          zIndex={win.z}
          minimized={win.minimized}
          pinned={win.pinned}
          onClose={() => closeWindow(win.id)}
          onMinimize={() => toggleMinimize(win.id)}
          onTogglePin={() => togglePin(win.id)}
          onFocus={() => bringToFront(win.id)}
          onMove={(x, y) => moveWindow(win.id, x, y)}
        >
          {renderPanel(win.id, orbState, setOrbState, { health, healthError, systemd }, { resources, homelab, onSlotSaved: () => getHomelabData().then(setHomelab) }, { print: printData }, { doctor: doctorData }, { agentsData, onStatusChanged: () => getAgents().then(setAgentsData) }, wikipedia, { messages, status, isStreaming, isThinking, clear }, instagram, internet, xData, facebookData, youtubeData)}
        </FloatingWindow>
      ))}

      <CommandBar
        onCommand={handleCommand}
        voiceState={voiceState}
        voiceTranscript={voiceTranscript}
        voiceError={voiceError}
        voiceToggle={voiceToggle}
        voiceStart={voiceStart}
        voiceStop={voiceStop}
        voiceCancel={voiceCancel}
      />
{/*
      <div className="dock">
        <button title="Conversation" onClick={() => openWindow('conversation')}><MessageSquare size={19} /></button>
        <button title="Goals" onClick={() => openWindow('goals')}><Target size={19} /></button>
        <button title="Agents" disabled><Bot size={19} /></button>
        <button className="dock-orb" title="Accueil" onClick={() => setOpenWindows([])} />
        <button title="Mémoire" onClick={() => openWindow('memory')}><Database size={19} /></button>
        <button title="Homelab" onClick={() => openWindow('homelab')}><Server size={19} /></button>
        <button title="Système" onClick={() => openWindow('dashboard')}><Cpu size={19} /></button>
      </div>
*/}
    </main>
  );
}
