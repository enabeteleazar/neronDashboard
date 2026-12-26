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
    </div>
  );
}
