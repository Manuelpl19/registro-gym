import { useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "registro-gym-v1";
const GROUPS = ["Pecho", "Espalda", "Pierna", "Hombro", "Bíceps", "Tríceps", "Abdomen", "Otro"];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.entries)) {
      return { entries: saved.entries, bodyweight: saved.bodyweight || [] };
    }
  } catch {
    /* sin datos */
  }
  return { entries: [], bodyweight: [] };
}
function fmt(n, dec = 1) {
  return Number(n || 0).toLocaleString("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: dec,
  });
}
function dateLabel(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
}
function oneRM(weight, reps) {
  return reps > 1 ? weight * (1 + reps / 30) : weight;
}

/** Agrupa las series por ejercicio con sus estadísticas. */
function groupByExercise(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = e.exercise.trim().toLowerCase();
    if (!map.has(key)) map.set(key, { name: e.exercise.trim(), group: e.group, sets: [] });
    map.get(key).sets.push(e);
  }
  return [...map.values()]
    .map((ex) => {
      const sets = [...ex.sets].sort((a, b) => a.date.localeCompare(b.date));
      const byDay = new Map();
      for (const s of sets) {
        byDay.set(s.date, Math.max(byDay.get(s.date) || 0, s.weight));
      }
      const days = [...byDay.entries()].map(([date, max]) => ({ date, max }));
      const pr = Math.max(...sets.map((s) => s.weight));
      const best1RM = Math.max(...sets.map((s) => oneRM(s.weight, s.reps)));
      const last = sets[sets.length - 1];
      const firstMax = days[0].max;
      const lastMax = days[days.length - 1].max;
      return {
        ...ex,
        sets: [...sets].reverse(),
        days,
        pr,
        best1RM,
        sessions: days.length,
        lastDate: last.date,
        progress: lastMax - firstMax,
        volume: sets.reduce((sum, s) => sum + s.weight * s.reps, 0),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

function Chart({ points, color = "#f97316", unit = "kg" }) {
  if (points.length < 2) {
    return (
      <p className="py-6 text-center text-sm text-zinc-500">
        Registra otro día para ver la evolución.
      </p>
    );
  }
  const W = 640;
  const H = 180;
  const PAD = 34;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i) => PAD + (i * (W - PAD * 2)) / (points.length - 1);
  const y = (v) => H - 26 - ((v - min) / span) * (H - 56);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${H - 22} L${x(0)},${H - 22} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de evolución">
      <defs>
        <linearGradient id={`fill-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line
          key={f}
          x1={PAD}
          x2={W - PAD}
          y1={H * f}
          y2={H * f}
          stroke="rgba(255,255,255,.07)"
          strokeDasharray="3 5"
        />
      ))}
      <path d={area} fill={`url(#fill-${color})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r="4.5" fill="#0a0a0a" stroke={color} strokeWidth="2.5" />
          {(i === 0 || i === points.length - 1 || p.value === max) && (
            <text x={x(i)} y={y(p.value) - 11} textAnchor="middle" fontSize="13" fontWeight="800" fill="#fafafa">
              {fmt(p.value)} {unit}
            </text>
          )}
          {(i === 0 || i === points.length - 1) && (
            <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="11" fill="#71717a">
              {dateLabel(p.date)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-3xl border border-white/[.08] bg-white/[.04] p-4">
      <p className="text-[11px] font-black uppercase tracking-[.09em] text-zinc-500">{label}</p>
      <p className="mt-1.5 text-[26px] font-black leading-none tracking-tight">{value}</p>
      {sub && <p className="mt-1.5 text-xs font-semibold text-zinc-500">{sub}</p>}
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(loadState);
  const [query, setQuery] = useState("");
  const [openExercise, setOpenExercise] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [showWeight, setShowWeight] = useState(false);
  const [toast, setToast] = useState("");
  const fileRef = useRef(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  };

  const exercises = useMemo(() => groupByExercise(state.entries), [state.entries]);
  const visible = exercises.filter((ex) =>
    ex.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const weekSessions = useMemo(() => {
    const since = new Date();
    since.setDate(since.getDate() - 6);
    const iso = since.toISOString().slice(0, 10);
    return new Set(state.entries.filter((e) => e.date >= iso).map((e) => e.date)).size;
  }, [state.entries]);

  const bodyPoints = [...state.bodyweight]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({ date: b.date, value: b.weight }));
  const bodyChange =
    bodyPoints.length > 1 ? bodyPoints[bodyPoints.length - 1].value - bodyPoints[0].value : 0;

  const addSet = (draft) => {
    const previousPR = Math.max(
      0,
      ...state.entries
        .filter((e) => e.exercise.trim().toLowerCase() === draft.exercise.trim().toLowerCase())
        .map((e) => e.weight),
    );
    setState((prev) => ({ ...prev, entries: [{ ...draft, id: uid() }, ...prev.entries] }));
    setShowForm(false);
    if (draft.weight > previousPR && previousPR > 0) {
      showToast(`🏆 ¡Nuevo récord en ${draft.exercise}: ${fmt(draft.weight)} kg!`);
    } else {
      showToast("Serie registrada 🏋️");
    }
  };

  const deleteSet = (id) => {
    setState((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== id) }));
    showToast("Serie borrada");
  };

  const addBodyweight = (weight, date) => {
    setState((prev) => ({
      ...prev,
      bodyweight: [
        ...prev.bodyweight.filter((b) => b.date !== date),
        { id: uid(), weight, date },
      ],
    }));
    setShowWeight(false);
    showToast("Peso corporal guardado");
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: "registro-gym", version: 2, ...state }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `registro-gym-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    showToast("Copia exportada");
  };

  const importData = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.entries)) throw new Error("formato");
      if (!confirm("Se importarán los datos y sustituirán los actuales. ¿Seguir?")) return;
      setState({ entries: data.entries, bodyweight: data.bodyweight || [] });
      showToast("Datos importados 🏋️");
    } catch {
      showToast("Ese archivo no es válido");
    }
  };

  const btnGhost =
    "h-[46px] rounded-2xl border border-zinc-800 bg-white/[.06] px-4 font-bold transition hover:bg-white/[.11]";

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#0a0a0a] text-zinc-50">
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-[6%] h-96 w-[40rem] rounded-full bg-orange-500/[.13] blur-3xl" />
        <div className="absolute -top-40 right-[2%] h-96 w-[34rem] rounded-full bg-yellow-400/[.08] blur-3xl" />
      </div>

      <header className="sticky top-0 z-30 border-b border-white/[.08] bg-black/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 sm:px-7">
          <div className="grid h-[52px] w-[52px] place-items-center rounded-2xl border border-zinc-700 bg-gradient-to-br from-zinc-800 to-zinc-950 text-[27px] shadow-[0_12px_30px_rgba(0,0,0,.6)]">
            🏋️
          </div>
          <div>
            <h1 className="text-[clamp(24px,3vw,34px)] font-black leading-none tracking-[-.035em]">
              Registro <span className="text-orange-500">del gym</span>
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Cada ejercicio con su evolución, su récord y su historial.
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar ejercicio…"
              aria-label="Buscar ejercicio"
              className="h-[46px] w-[min(260px,70vw)] rounded-2xl border border-zinc-800 bg-white/[.06] px-4 text-[15px] outline-none transition placeholder:text-zinc-500 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15"
            />
            <button type="button" onClick={exportData} className={btnGhost}>
              Exportar
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={btnGhost}>
              Importar
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                if (e.target.files[0]) importData(e.target.files[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="h-[46px] rounded-2xl bg-orange-500 px-5 font-black text-black shadow-[0_10px_28px_rgba(249,115,22,.3)] transition hover:brightness-110"
            >
              ＋ Registrar serie
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1180px] px-5 pb-24 sm:px-7">
        <section className="grid grid-cols-2 gap-3 pt-6 lg:grid-cols-4">
          <Stat label="Ejercicios" value={exercises.length} sub="en tu registro" />
          <Stat label="Series totales" value={state.entries.length} sub="registradas" />
          <Stat label="Sesiones" value={weekSessions} sub="en los últimos 7 días" />
          <Stat
            label="Peso corporal"
            value={bodyPoints.length ? `${fmt(bodyPoints[bodyPoints.length - 1].value)} kg` : "—"}
            sub={
              bodyPoints.length > 1
                ? `${bodyChange > 0 ? "+" : ""}${fmt(bodyChange)} kg desde el inicio`
                : "sin registrar"
            }
          />
        </section>

        <div className="mt-10 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black tracking-tight">Tus ejercicios</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Ordenados por el último entrenado. Toca uno para ver su historial.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-white/[.07] px-3 py-1 text-sm font-black text-zinc-400">
            {visible.length}
          </span>
        </div>

        {visible.length === 0 ? (
          <div className="mt-6 rounded-[28px] border border-dashed border-zinc-800 bg-white/[.03] px-6 py-16 text-center">
            <div className="text-6xl">🏋️</div>
            <h3 className="mt-4 text-2xl font-black tracking-tight">
              {state.entries.length ? "Ningún ejercicio coincide" : "Aún no hay ejercicios"}
            </h3>
            <p className="mx-auto mt-2 max-w-sm text-zinc-400">
              {state.entries.length
                ? "Prueba con otro nombre en el buscador."
                : "Registra tu primera serie y el ejercicio aparecerá aquí con su gráfica."}
            </p>
            {!state.entries.length && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="mt-6 h-[46px] rounded-2xl bg-orange-500 px-5 font-black text-black shadow-[0_10px_28px_rgba(249,115,22,.3)] transition hover:brightness-110"
              >
                ＋ Registrar mi primera serie
              </button>
            )}
          </div>
        ) : (
          <section className="mt-6 grid gap-4 md:grid-cols-2">
            {visible.map((ex) => (
              <ExerciseCard
                key={ex.name}
                exercise={ex}
                open={openExercise === ex.name}
                onToggle={() => setOpenExercise(openExercise === ex.name ? null : ex.name)}
                onDeleteSet={deleteSet}
              />
            ))}
          </section>
        )}

        <section className="mt-10 rounded-[28px] border border-white/[.08] bg-white/[.04] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black tracking-tight">⚖️ Peso corporal</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {bodyPoints.length
                  ? `Último: ${fmt(bodyPoints[bodyPoints.length - 1].value)} kg · ${dateLabel(bodyPoints[bodyPoints.length - 1].date)}`
                  : "Apunta tu peso para ver cómo evoluciona."}
              </p>
            </div>
            <button type="button" onClick={() => setShowWeight(true)} className={btnGhost}>
              ＋ Apuntar peso
            </button>
          </div>
          <div className="mt-4">
            <Chart points={bodyPoints} color="#facc15" />
          </div>
        </section>
      </main>

      {showForm && (
        <SetForm
          exercises={exercises}
          onClose={() => setShowForm(false)}
          onSave={addSet}
        />
      )}
      {showWeight && (
        <WeightForm onClose={() => setShowWeight(false)} onSave={addBodyweight} />
      )}
      {toast && (
        <div
          role="status"
          className="fixed bottom-7 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-white px-5 py-3 text-center font-black text-black shadow-[0_20px_50px_rgba(0,0,0,.6)] [animation:toastIn_.25s_ease]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function ExerciseCard({ exercise: ex, open, onToggle, onDeleteSet }) {
  const progressColor =
    ex.progress > 0 ? "text-emerald-400" : ex.progress < 0 ? "text-red-400" : "text-zinc-500";
  return (
    <article className="overflow-hidden rounded-[28px] border border-white/[.08] bg-gradient-to-b from-white/[.06] to-white/[.03] shadow-[0_20px_44px_rgba(0,0,0,.45)]">
      <button type="button" onClick={onToggle} className="w-full cursor-pointer p-5 text-left sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[21px] font-black tracking-tight">{ex.name}</h3>
            <p className="mt-1 text-sm font-semibold text-zinc-500">
              {ex.group} · {ex.sessions} {ex.sessions === 1 ? "sesión" : "sesiones"} · último{" "}
              {dateLabel(ex.lastDate)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-black uppercase tracking-[.09em] text-zinc-500">Récord</p>
            <p className="text-2xl font-black leading-tight text-orange-500">{fmt(ex.pr)} kg</p>
          </div>
        </div>

        <div className="mt-4">
          <Chart points={ex.days.map((d) => ({ date: d.date, value: d.max }))} />
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-black/30 px-2 py-2.5">
            <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">1RM est.</p>
            <p className="mt-0.5 font-black">{fmt(ex.best1RM)} kg</p>
          </div>
          <div className="rounded-2xl bg-black/30 px-2 py-2.5">
            <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">Progreso</p>
            <p className={`mt-0.5 font-black ${progressColor}`}>
              {ex.progress > 0 ? "+" : ""}
              {fmt(ex.progress)} kg
            </p>
          </div>
          <div className="rounded-2xl bg-black/30 px-2 py-2.5">
            <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">Volumen</p>
            <p className="mt-0.5 font-black">{fmt(ex.volume, 0)} kg</p>
          </div>
        </div>

        <p className="mt-4 text-center text-xs font-black uppercase tracking-[.09em] text-zinc-500">
          {open ? "Ocultar historial ▴" : "Ver historial ▾"}
        </p>
      </button>

      {open && (
        <div className="border-t border-white/[.08] px-5 pb-5 pt-2 sm:px-6 [animation:fadeIn_.2s_ease]">
          {ex.sets.map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-3 border-b border-white/[.05] py-3 last:border-0"
            >
              <span className="w-16 shrink-0 text-sm font-bold text-zinc-500">
                {dateLabel(s.date)}
              </span>
              <span className="font-black">
                {fmt(s.weight)} kg <span className="font-semibold text-zinc-500">× {s.reps} reps</span>
              </span>
              {s.weight === ex.pr && <span title="Récord personal">🏆</span>}
              <span className="ml-auto text-sm font-semibold text-zinc-500">
                {fmt(s.weight * s.reps, 0)} kg vol.
              </span>
              <button
                type="button"
                onClick={() => {
                  if (confirm("¿Borrar esta serie?")) onDeleteSet(s.id);
                }}
                aria-label="Borrar serie"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] text-zinc-400 transition hover:border-red-500/40 hover:text-red-300"
              >
                🗑
              </button>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Modal({ title, hint, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm [animation:fadeIn_.2s_ease]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-[26px] border border-zinc-700 bg-zinc-950 p-6 shadow-[0_40px_100px_rgba(0,0,0,.85)] [animation:rise_.28s_ease] sm:p-7"
      >
        <h2 className="text-[25px] font-black tracking-[-.025em]">{title}</h2>
        <p className="mt-1 text-sm text-zinc-400">{hint}</p>
        {children}
      </div>
    </div>
  );
}

const labelCls = "mt-5 block text-xs font-black uppercase tracking-[.07em] text-zinc-400";
const fieldCls =
  "mt-2 w-full rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-base text-zinc-50 outline-none transition placeholder:text-zinc-600 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15";

function SetForm({ exercises, onClose, onSave }) {
  const [exercise, setExercise] = useState("");
  const [group, setGroup] = useState("Pecho");
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [date, setDate] = useState(today());
  const nameRef = useRef(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const known = exercises.find(
    (ex) => ex.name.toLowerCase() === exercise.trim().toLowerCase(),
  );

  const submit = (e) => {
    e.preventDefault();
    const w = parseFloat(String(weight).replace(",", "."));
    const r = parseInt(reps, 10);
    if (!exercise.trim() || !(w > 0) || !(r > 0) || !date) return;
    onSave({ exercise: exercise.trim(), group: known?.group || group, weight: w, reps: r, date });
  };

  return (
    <Modal title="Registrar serie" hint="El ejercicio se crea solo si es nuevo." onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="ex-name" className={labelCls}>
          Ejercicio
        </label>
        <input
          id="ex-name"
          ref={nameRef}
          value={exercise}
          onChange={(e) => setExercise(e.target.value)}
          list="exercise-names"
          placeholder="Ej.: Press banca"
          autoComplete="off"
          className={fieldCls}
        />
        <datalist id="exercise-names">
          {exercises.map((ex) => (
            <option key={ex.name} value={ex.name} />
          ))}
        </datalist>
        {known && (
          <p className="mt-2 text-sm font-semibold text-zinc-500">
            Récord actual: <span className="text-orange-500">{fmt(known.pr)} kg</span> ·{" "}
            {known.sessions} sesiones
          </p>
        )}

        {!known && (
          <>
            <span className={labelCls}>Grupo muscular</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroup(g)}
                  aria-pressed={group === g}
                  className={`rounded-full px-4 py-2.5 text-sm font-bold transition ${
                    group === g
                      ? "bg-white text-black"
                      : "border border-zinc-800 bg-white/[.05] text-zinc-400 hover:bg-white/[.1] hover:text-zinc-50"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="ex-weight" className={labelCls}>
              Peso (kg)
            </label>
            <input
              id="ex-weight"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              inputMode="decimal"
              placeholder="60"
              className={fieldCls}
            />
          </div>
          <div>
            <label htmlFor="ex-reps" className={labelCls}>
              Reps
            </label>
            <input
              id="ex-reps"
              value={reps}
              onChange={(e) => setReps(e.target.value)}
              inputMode="numeric"
              placeholder="8"
              className={fieldCls}
            />
          </div>
          <div>
            <label htmlFor="ex-date" className={labelCls}>
              Fecha
            </label>
            <input
              id="ex-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={fieldCls}
            />
          </div>
        </div>

        <div className="mt-7 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-[46px] rounded-2xl border border-zinc-800 bg-white/[.06] px-5 font-bold transition hover:bg-white/[.11]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="h-[46px] rounded-2xl bg-orange-500 px-5 font-black text-black shadow-[0_10px_28px_rgba(249,115,22,.3)] transition hover:brightness-110"
          >
            Guardar serie
          </button>
        </div>
      </form>
    </Modal>
  );
}

function WeightForm({ onClose, onSave }) {
  const [weight, setWeight] = useState("");
  const [date, setDate] = useState(today());
  return (
    <Modal title="Peso corporal" hint="Un apunte por día; si repites fecha se actualiza." onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const w = parseFloat(String(weight).replace(",", "."));
          if (w > 0 && date) onSave(w, date);
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="bw-weight" className={labelCls}>
              Peso (kg)
            </label>
            <input
              id="bw-weight"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              inputMode="decimal"
              placeholder="75,5"
              autoFocus
              className={fieldCls}
            />
          </div>
          <div>
            <label htmlFor="bw-date" className={labelCls}>
              Fecha
            </label>
            <input
              id="bw-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={fieldCls}
            />
          </div>
        </div>
        <div className="mt-7 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-[46px] rounded-2xl border border-zinc-800 bg-white/[.06] px-5 font-bold transition hover:bg-white/[.11]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="h-[46px] rounded-2xl bg-yellow-400 px-5 font-black text-black shadow-[0_10px_28px_rgba(250,204,21,.25)] transition hover:brightness-110"
          >
            Guardar peso
          </button>
        </div>
      </form>
    </Modal>
  );
}
