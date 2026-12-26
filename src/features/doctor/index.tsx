import { useEffect, useState } from 'react';
import type { DoctorData } from '../../lib/neronApi';

const LABELS: Record<string, string> = {
  server_health: 'Santé du serveur',
  server_status: 'État du serveur',
  llm_health: 'Santé du LLM',
  memory_health: 'Santé de la mémoire',
  voice_health: 'Santé de la voix',
  core_health: 'Santé du Core',
};

function label(name: string): string {
  return LABELS[name] ?? name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}


type SystemInfo = {
  cpu: { percent: number; count: number; status: string };
  memory: { percent: number; used_mb: number; total_mb: number; status: string };
  disk: { percent: number; used_gb: number; total_gb: number; free_gb: number; status: string };
  global_status: string;
};
type DiskInfo = {
  name: string; available: boolean; model?: string; capacity_gb?: number;
  smart_passed?: boolean; worn?: boolean; status?: string;
  reallocated_sectors?: number; pending_sectors?: number;
  offline_uncorrectable?: number; power_on_hours?: number; temperature_c?: number;
  crc_errors?: number; error?: string;
};
type ServiceInfo = { service: string; state: string; active: boolean; pid: number | null; status: string };

function Gauge({ label, percent, detail }: { label: string; percent: number; detail: string }) {
  const level = percent >= 90 ? 'ko' : percent >= 75 ? 'warn' : 'ok';
  return (
    <div className="doctor-gauge">
      <div className="doctor-gauge-head"><span>{label}</span><b>{Math.round(percent)} %</b></div>
      <div className="doctor-bar"><i className={level} style={{ width: Math.min(100, percent) + '%' }} /></div>
      <small>{detail}</small>
    </div>
  );
}

function DoctorExtra() {
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch('/api-doctor/monitor/system').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setSystem(d); }).catch(() => {});
      fetch('/api-doctor/monitor/disks').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setDisks(d.disks ?? []); }).catch(() => {});
      fetch('/api-doctor/monitor/services').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setServices(Object.values(d)); }).catch(() => {});
    };
    load();
    const id = window.setInterval(load, 10000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  if (!system && services.length === 0) return null;
  return (
    <>
      {system && (
        <div className="doctor-gauges">
          <Gauge label="Processeur" percent={system.cpu.percent} detail={system.cpu.count + ' cœurs'} />
          <Gauge label="Mémoire" percent={system.memory.percent} detail={(system.memory.used_mb / 1024).toFixed(1) + ' / ' + (system.memory.total_mb / 1024).toFixed(1) + ' Go'} />
          <Gauge label="Disque" percent={system.disk.percent} detail={system.disk.used_gb + ' / ' + system.disk.total_gb + ' Go · ' + system.disk.free_gb + ' Go libres'} />
        </div>
      )}
      {disks.length > 0 && (
        <>
          <h3 className="doctor-title">Disques</h3>
          <ul className="doctor-list">
            {disks.map((d) => (
              <li key={d.name} className={d.status === 'ok' ? 'doctor-row ok' : 'doctor-row ko'}>
                <span className="doctor-dot" />
                <span className="doctor-name">{d.model ?? d.name}{d.capacity_gb ? ' · ' + d.capacity_gb + ' Go' : ''}</span>
                <span className="doctor-meta">
                  {!d.available ? (d.error ?? 'SMART indisponible')
                    : d.smart_passed === false ? 'SMART en échec'
                    : d.worn ? 'signes d usure'
                    : 'SMART OK'}
                  {d.temperature_c ? ' · ' + d.temperature_c + ' °C' : ''}
                  {d.power_on_hours ? ' · ' + Math.round(d.power_on_hours / 24 / 365 * 10) / 10 + ' ans d usage' : ''}
                </span>
                <b>{d.status === 'ok' ? 'OK' : d.status === 'warning' ? 'USÉ' : 'KO'}</b>
                {d.available && ((d.reallocated_sectors ?? 0) > 0 || (d.pending_sectors ?? 0) > 0 || (d.offline_uncorrectable ?? 0) > 0) && (
                  <small className="doctor-error">
                    Secteurs réalloués : {d.reallocated_sectors ?? 0} · en attente : {d.pending_sectors ?? 0} · incorrigibles : {d.offline_uncorrectable ?? 0}
                  </small>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {services.length > 0 && (
        <>
          <h3 className="doctor-title">Services</h3>
          <ul className="doctor-list">
            {services.map((s) => (
              <li key={s.service} className={s.active ? 'doctor-row ok' : 'doctor-row ko'}>
                <span className="doctor-dot" />
                <span className="doctor-name">{s.service.replace('neron@', '')}</span>
                <span className="doctor-meta">{s.active ? 'actif' + (s.pid ? ' · pid ' + s.pid : '') : s.state}</span>
                <b>{s.active ? 'OK' : 'KO'}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function DoctorPanel({ doctor }: { doctor: DoctorData | null }) {
  const props: DoctorData = doctor ?? { reachable: false, probes: {} };
  const probes = Object.entries(props.probes ?? {});
  const okCount = probes.filter(([, p]) => p.ok).length;
  const allOk = props.all_ok ?? (probes.length > 0 && okCount === probes.length);

  if (!props.reachable) {
    return (
      <div className="doctor-panel">
        <div className="doctor-summary doctor-ko">
          <span className="doctor-dot" />
          <div>
            <strong>Doctor injoignable</strong>
            <small>Le service de diagnostic ne répond pas.</small>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="doctor-panel">
      <div className={allOk ? 'doctor-summary doctor-ok' : 'doctor-summary doctor-ko'}>
        <span className="doctor-dot" />
        <div>
          <strong>{allOk ? 'Tout va bien' : 'Problème détecté'}</strong>
          <small>{okCount}/{probes.length} sondes au vert</small>
        </div>
      </div>
      <ul className="doctor-list">
        {probes.map(([name, probe]) => (
          <li key={name} className={probe.ok ? 'doctor-row ok' : 'doctor-row ko'}>
            <span className="doctor-dot" />
            <span className="doctor-name">{label(name)}</span>
            <span className="doctor-meta">
              {probe.latency_ms !== null && probe.latency_ms !== undefined
                ? Math.round(probe.latency_ms) + ' ms'
                : ''}
              {probe.code ? ' · HTTP ' + probe.code : ''}
            </span>
            <b>{probe.ok ? 'OK' : 'KO'}</b>
            {probe.error && <small className="doctor-error">{probe.error}</small>}
          </li>
        ))}
      </ul>
      <DoctorExtra />
    </div>
  );
}
