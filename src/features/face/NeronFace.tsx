import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Color, Group, MathUtils, TextureLoader, Vector2 } from "three";
import "./NeronFace.css";

export type FaceState = "idle" | "thinking" | "working" | "alert";

const COLOR: Record<FaceState, string> = {
  idle: "#7fc4ff",
  thinking: "#a892ff",
  working: "#5ee7ff",
  alert: "#ff6b6b",
};



type Pointer = { x: number; y: number; t: number };

/* Avatar holographique : image fournie par Eleazar le 26/12/2026
   (public/neron-avatar.jpg), projetee sur un plan avec fondu circulaire,
   scanlines et teinte selon l etat, entouree d anneaux et de particules. */
const AVATAR_IMG = import.meta.env.BASE_URL + "neron-avatar.jpg";

function Head({
  state,
  level,
  color,
  pointer,
}: {
  state: FaceState;
  level: number;
  color: string;
  pointer: React.MutableRefObject<Pointer>;
  bust: boolean;
}) {
  const group = useRef<Group>(null);
  const ring1 = useRef<any>(null);
  const ring2 = useRef<any>(null);
  const mat = useRef<any>(null);
  const t = useRef(0);
  const gaze = useRef(new Vector2());

  const uniforms = useMemo(() => ({
    uTex: { value: new TextureLoader().load(AVATAR_IMG) },
    uTime: { value: 0 },
    uTint: { value: new Color(color) },
    uLevel: { value: 0 },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const particles = useMemo(() => {
    const n = 420;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 1.25 + Math.random() * 0.6;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) * 1.1;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th) - 0.3;
    }
    return pos;
  }, []);

  useFrame((_, dt) => {
    t.current += dt;
    const now = t.current;
    const speed = state === "thinking" ? 2.2 : state === "working" ? 1.5 : 0.6;
    if (ring1.current) { ring1.current.rotation.z += dt * 0.4 * speed; }
    if (ring2.current) { ring2.current.rotation.z -= dt * 0.28 * speed; }
    if (mat.current) {
      mat.current.uniforms.uTime.value = now;
      mat.current.uniforms.uLevel.value += (Math.min(1, level) - mat.current.uniforms.uLevel.value) * Math.min(1, dt * 10);
      mat.current.uniforms.uTint.value.lerp(new Color(color), Math.min(1, dt * 4));
    }
    const wall = performance.now() / 1000;
    const active = wall - pointer.current.t < 4;
    const gx = active ? pointer.current.x * 2 : Math.sin(now * 0.35) * 0.22;
    const gy = active ? pointer.current.y * 2 : Math.sin(now * 0.27) * 0.14;
    const k = Math.min(1, dt * 5);
    gaze.current.x += (gx - gaze.current.x) * k;
    gaze.current.y += (gy - gaze.current.y) * k;
    if (group.current) {
      group.current.rotation.y = MathUtils.clamp(gaze.current.x * 0.28, -0.32, 0.32);
      group.current.rotation.x = MathUtils.clamp(-gaze.current.y * 0.18, -0.2, 0.2);
      group.current.position.y = Math.sin(now * 0.8) * 0.035;
      const breathe = 1 + Math.sin(now * 1.4) * 0.012;
      group.current.scale.setScalar(breathe);
    }
  });

  return (
    <group ref={group}>
      <mesh>
        <planeGeometry args={[2.9, 2.9]} />
        <shaderMaterial
          ref={mat}
          transparent
          depthWrite={false}
          uniforms={uniforms}
          vertexShader={"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"}
          fragmentShader={"uniform sampler2D uTex; uniform float uTime; uniform vec3 uTint; uniform float uLevel; varying vec2 vUv; void main() { vec4 tex = texture2D(uTex, vUv); float d = distance(vUv, vec2(0.5, 0.52)); float mask = smoothstep(0.5, 0.34, d); float scan = 0.94 + 0.06 * sin(vUv.y * 420.0 + uTime * 6.0); float flicker = 0.97 + 0.03 * sin(uTime * 23.0) * sin(uTime * 7.3); vec3 col = tex.rgb * scan * flicker; col += uTint * uLevel * 0.35 * tex.rgb; float a = mask * (0.92 + 0.08 * sin(uTime * 1.4)); gl_FragColor = vec4(col, a); }"}
        />
      </mesh>
      <mesh ref={ring1} position={[0, 0.05, -0.15]}>
        <torusGeometry args={[1.32, 0.014, 12, 160]} />
        <meshBasicMaterial color={color} transparent opacity={0.8} />
      </mesh>
      <mesh ref={ring2} position={[0, 0.05, -0.25]} rotation={[0.22, 0.15, 0]}>
        <torusGeometry args={[1.5, 0.009, 12, 160]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} />
      </mesh>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particles, 3]} />
        </bufferGeometry>
        <pointsMaterial color={color} size={0.018} transparent opacity={0.75} sizeAttenuation />
      </points>
    </group>
  );
}

export function NeronFace({
  state = "idle",
  level = 0,
  bust = false,
  present = true,
}: {
  state?: FaceState;
  level?: number;
  bust?: boolean;
  /** Presence multi-appareils : false = estompe/reduit, JAMAIS demonte. */
  present?: boolean;
}) {
  const pointer = useRef<Pointer>({ x: 0, y: 0, t: -99 });
  const shell = useRef<HTMLDivElement>(null);
  const offset = useRef({ x: 0, y: 0 });
  const [docked, setDocked] = useState(false);
  const origin = useRef({ x: 0, y: 0 });   // centre du visage a l'ecran
  // Memorise le dernier slot utilise : evite de re-mesurer/re-transformer
  // a chaque mutation DOM sans rapport (streaming de tokens, jauges...),
  // ce qui pouvait capturer l'element EN PLEIN MILIEU d'une transition
  // de position et fausser durablement le calcul (~10px de derive constatee).
  const lastSlotRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const dockedRef = useRef(false);

  /* Deplace l'avatar vers la plus grande zone libre a chaque ouverture/fermeture. */
  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const zoneEl = (el.closest(".orb-zone") as HTMLElement) ?? el.parentElement;
    if (!zoneEl) return;

    const place = () => {
      const z = zoneEl.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const baseX = r.left + r.width / 2 - offset.current.x;
      const baseY = r.top + r.height / 2 - offset.current.y;

      /* mode buste : on se pose sur l'emplacement vide de la sidebar */
      const slot = document.querySelector(".face-slot")?.getBoundingClientRect();
      const canDock = !!(bust && slot && slot.height >= 80 && slot.width >= 60);
      if (canDock !== dockedRef.current) {
        dockedRef.current = canDock;
        setDocked(canDock);
        schedule();            // remesure une fois la classe appliquee
        return;
      }
      if (bust && !canDock) return;   // slot introuvable : pas de repli au centre
      if (canDock && slot) {
        const prev = lastSlotRef.current;
        const unchanged = prev
          && Math.abs(prev.x - slot.left) < 1
          && Math.abs(prev.y - slot.top) < 1
          && Math.abs(prev.w - slot.width) < 1
          && Math.abs(prev.h - slot.height) < 1;
        if (unchanged) return;   // deja bien positionne : ne pas re-mesurer en vol
        lastSlotRef.current = { x: slot.left, y: slot.top, w: slot.width, h: slot.height };

        const next = {
          x: slot.left + slot.width / 2 - baseX,
          y: slot.top + slot.height / 2 - baseY,
        };
        offset.current = next;
        origin.current = { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 };
        el.style.transitionDuration = "0.45s";
        el.style.transform = `translate(${next.x}px, ${next.y}px)`;
        return;
      }

    };

    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(place, 80);
    };

    schedule();
    /* childList seulement : ne se declenche pas pendant le glissement d'une fenetre */
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);

    return () => {
      window.clearTimeout(timer);
      mo.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [bust]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      /* origine = le visage lui-meme, sinon l'avatar colle au bord gauche
         reste en butee de clamp des que le curseur passe a droite */
      const ox = origin.current.x || window.innerWidth / 2;
      const oy = origin.current.y || window.innerHeight / 2;
      pointer.current.x = (e.clientX - ox) / window.innerWidth;
      pointer.current.y = (e.clientY - oy) / window.innerHeight;
      pointer.current.t = performance.now() / 1000;
    };
    const onLeave = () => {
      pointer.current.t = -99;
    };
    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  return (
    <div
      ref={shell}
      className={[
        "neron-face",
        docked && "neron-face--bust",
        !present && "neron-face--hidden",
      ].filter(Boolean).join(" ")}
      style={{ ["--accent" as any]: COLOR[state] }}
    >
      <div className="neron-face__halo" />
      <Canvas
        camera={{ position: [0, 0, 4.4], fov: 30 }}
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true }}
        /* Coupe completement la boucle de rendu quand cet appareil n'a pas
           la presence : sans ca, le VRM entier (os, regard, clignement)
           continue de tourner a plein regime pour un rendu invisible. */
        frameloop={present ? "always" : "never"}
      >
        <ambientLight intensity={1} />
        <Suspense fallback={null}>
          <Head state={state} level={level} color={COLOR[state]} pointer={pointer} bust={docked} />
        </Suspense>
      </Canvas>
    </div>
  );
}

export default NeronFace;
