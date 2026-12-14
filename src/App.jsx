import { useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "registro-gym-v1";
const GROUPS = ["Pecho", "Espalda", "Pierna", "Hombro", "Bíceps", "Tríceps", "Abdomen", "Otro"];
const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
function dateLabel(iso, long = false) {
  return new Date(iso + "T12:00:00").toLocaleDateString("es-ES", {
    ...(long ? { weekday: "long" } : {}),
    day: "numeric",
    month: long ? "long" : "short",
    ...(long ? { year: "numeric" } : {}),
  });
}
function oneRM(weight, reps) {
  return reps > 1 ? weight * (1 + reps / 30) : weight;
}

/** Días de entrenamiento: fecha → ejercicios con sus series. */
function groupByDay(entries) {
  const days = new Map();
  for (const e of entries) {
    if (!days.has(e.date)) days.set(e.date, new Map());
    const exercises = days.get(e.date);
    const key = e.exercise.trim().toLowerCase();
    if (!exercises.has(key))
      exercises.set(key, { name: e.exercise.trim(), group: e.group, sets: [] });
    exercises.get(key).sets.push(e);
  }
  return [...days.entries()]
    .map(([date, exercises]) => {
      const list = [...exercises.values()].map((ex) => ({
        ...ex,
        sets: [...ex.sets].sort((a, b) => (a.set || 0) - (b.set || 0)),
      }));
      return {
        date,
        exercises: list,
        totalSets: list.reduce((n, ex) => n + ex.sets.length, 0),
        volume: list.reduce(
          (sum, ex) => sum + ex.sets.reduce((s, set) => s + set.weight * set.reps, 0),
          0,
        ),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Estadísticas por ejercicio a partir de todas sus series. */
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
      for (const s of sets) byDay.set(s.date, Math.max(byDay.get(s.date) || 0, s.weight));
      const days = [...byDay.entries()].map(([date, max]) => ({ date, max }));
      return {
        ...ex,
        sets: [...sets].reverse(),
        days,
        pr: Math.max(...sets.map((s) => s.weight)),
        best1RM: Math.max(...sets.map((s) => oneRM(s.weight, s.reps))),
        sessions: days.length,
        lastDate: sets[sets.length - 1].date,
        progress: days[days.length - 1].max - days[0].max,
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
  const gid = `fill-${color.replace("#", "")}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de evolución">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={H * f} y2={H * f} stroke="rgba(255,255,255,.07)" strokeDasharray="3 5" />
      ))}
      <path d={area} fill={`url(#${gid})`} />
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

const btnGhost =
  "h-[46px] rounded-2xl border border-zinc-800 bg-white/[.06] px-4 font-bold transition hover:bg-white/[.11]";
const btnPrimary =
  "h-[46px] rounded-2xl bg-orange-500 px-5 font-black text-black shadow-[0_10px_28px_rgba(249,115,22,.3)] transition hover:brightness-110";
const labelCls = "mt-5 block text-xs font-black uppercase tracking-[.07em] text-zinc-400";
const fieldCls =
  "mt-2 w-full rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-base text-zinc-50 outline-none transition placeholder:text-zinc-600 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15";

export default function App() {
  const [state, setState] = useState(loadState);
  const [view, setView] = useState("calendario");
  const [selectedDay, setSelectedDay] = useState(today());
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [query, setQuery] = useState("");
  const [openExercise, setOpenExercise] = useState(null);
  const [dayForm, setDayForm] = useState(null); // null | {date, initial}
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
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  };

  const days = useMemo(() => groupByDay(state.entries), [state.entries]);
  const dayMap = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const exercises = useMemo(() => groupByExercise(state.entries), [state.entries]);
  const visibleExercises = exercises.filter((ex) =>
    ex.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const streak = useMemo(() => {
    // Días entrenados en los últimos 7 días y racha de semanas con entreno.
    const since = new Date();
    since.setDate(since.getDate() - 6);
    const iso = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, "0")}-${String(since.getDate()).padStart(2, "0")}`;
    return days.filter((d) => d.date >= iso).length;
  }, [days]);

  const bodyPoints = [...state.bodyweight]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({ date: b.date, value: b.weight }));
  const bodyChange =
    bodyPoints.length > 1 ? bodyPoints[bodyPoints.length - 1].value - bodyPoints[0].value : 0;

  /** Guarda un día completo: sustituye las series de esa fecha. */
  const saveDay = (date, exercisesDraft) => {
    const previousPRs = new Map(exercises.map((ex) => [ex.name.toLowerCase(), ex.pr]));
    const newEntries = [];
    const records = [];
    for (const ex of exercisesDraft) {
      ex.sets.forEach((set, i) => {
        newEntries.push({
          id: uid(),
          date,
          exercise: ex.name.trim(),
          group: ex.group,
          weight: set.weight,
          reps: set.reps,
          set: i + 1,
        });
      });
      const best = Math.max(...ex.sets.map((s) => s.weight));
      const prev = previousPRs.get(ex.name.trim().toLowerCase());
      if (prev && best > prev) records.push(`${ex.name.trim()} ${fmt(best)} kg`);
    }
    setState((prev) => ({
      ...prev,
      entries: [...prev.entries.filter((e) => e.date !== date), ...newEntries],
    }));
    setDayForm(null);
    setSelectedDay(date);
    showToast(
      records.length
        ? `🏆 ¡Récord en ${records.join(", ")}!`
        : `Entrenamiento del ${dateLabel(date)} guardado 🏋️`,
    );
  };

  const deleteDay = (date) => {
    setState((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.date !== date) }));
    showToast("Día borrado");
  };

  const addBodyweight = (weight, date) => {
    setState((prev) => ({
      ...prev,
      bodyweight: [...prev.bodyweight.filter((b) => b.date !== date), { id: uid(), weight, date }],
    }));
    setShowWeight(false);
    showToast("Peso corporal guardado");
  };

  const exportData = () => {
    const blob = new Blob(
      [JSON.stringify({ app: "registro-gym", version: 3, ...state }, null, 2)],
      { type: "application/json" },
    );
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

  const openDayForm = (date) => {
    const existing = dayMap.get(date);
    setDayForm({
      date,
      initial: existing
        ? existing.exercises.map((ex) => ({
            name: ex.name,
            group: ex.group,
            sets: ex.sets.map((s) => ({ weight: String(s.weight), reps: String(s.reps) })),
          }))
        : null,
    });
  };

  const views = [
    { id: "calendario", label: "📅 Calendario" },
    { id: "dias", label: "🗂 Registro de días" },
    { id: "ejercicios", label: "🏋️ Ejercicios" },
    { id: "peso", label: "⚖️ Peso corporal" },
  ];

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
              Tu entrenamiento día a día, ejercicio a ejercicio, serie a serie.
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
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
            <button type="button" onClick={() => openDayForm(today())} className={btnPrimary}>
              ＋ Registrar entrenamiento
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1180px] px-5 pb-24 sm:px-7">
        <section className="grid grid-cols-2 gap-3 pt-6 lg:grid-cols-4">
          <Stat label="Días entrenados" value={days.length} sub="en total" />
          <Stat label="Esta semana" value={streak} sub="días en los últimos 7" />
          <Stat label="Ejercicios" value={exercises.length} sub="distintos" />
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

        <nav aria-label="Vistas" className="mt-8 flex flex-wrap gap-2">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setView(v.id)}
              aria-pressed={view === v.id}
              className={`rounded-full px-4 py-2.5 text-sm font-black transition ${
                view === v.id
                  ? "bg-white text-black"
                  : "border border-zinc-800 bg-white/[.04] text-zinc-400 hover:bg-white/[.09] hover:text-zinc-50"
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>

        {view === "calendario" && (
          <section className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <Calendar
              cursor={monthCursor}
              setCursor={setMonthCursor}
              dayMap={dayMap}
              selectedDay={selectedDay}
              onSelect={setSelectedDay}
            />
            <DayDetail
              day={dayMap.get(selectedDay)}
              date={selectedDay}
              onEdit={() => openDayForm(selectedDay)}
              onDelete={() => {
                if (confirm(`¿Borrar el entrenamiento del ${dateLabel(selectedDay, true)}?`))
                  deleteDay(selectedDay);
              }}
            />
          </section>
        )}

        {view === "dias" && (
          <section className="mt-6 space-y-3">
            {days.length === 0 ? (
              <EmptyState onNew={() => openDayForm(today())} />
            ) : (
              days.map((day) => (
                <DayRow
                  key={day.date}
                  day={day}
                  onOpen={() => {
                    setSelectedDay(day.date);
                    setMonthCursor({
                      year: Number(day.date.slice(0, 4)),
                      month: Number(day.date.slice(5, 7)) - 1,
                    });
                    setView("calendario");
                  }}
                  onEdit={() => openDayForm(day.date)}
                />
              ))
            )}
          </section>
        )}

        {view === "ejercicios" && (
          <section className="mt-6">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar ejercicio…"
              aria-label="Buscar ejercicio"
              className="h-[46px] w-full max-w-sm rounded-2xl border border-zinc-800 bg-white/[.06] px-4 text-[15px] outline-none transition placeholder:text-zinc-500 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15"
            />
            {visibleExercises.length === 0 ? (
              <div className="mt-4">
                <EmptyState onNew={() => openDayForm(today())} />
              </div>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {visibleExercises.map((ex) => (
                  <ExerciseCard
                    key={ex.name}
                    exercise={ex}
                    open={openExercise === ex.name}
                    onToggle={() => setOpenExercise(openExercise === ex.name ? null : ex.name)}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {view === "peso" && (
          <section className="mt-6 rounded-[28px] border border-white/[.08] bg-white/[.04] p-5 sm:p-6">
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
            {bodyPoints.length > 0 && (
              <div className="mt-2">
                {[...bodyPoints].reverse().map((p) => (
                  <div
                    key={p.date}
                    className="flex items-center justify-between border-b border-white/[.05] py-2.5 last:border-0"
                  >
                    <span className="text-sm font-bold text-zinc-500">{dateLabel(p.date, true)}</span>
                    <span className="font-black">{fmt(p.value)} kg</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {dayForm && (
        <DayForm
          key={dayForm.date}
          date={dayForm.date}
          initial={dayForm.initial}
          knownExercises={exercises}
          lastDay={days.find((d) => d.date !== dayForm.date)}
          onClose={() => setDayForm(null)}
          onSave={saveDay}
        />
      )}
      {showWeight && <WeightForm onClose={() => setShowWeight(false)} onSave={addBodyweight} />}
      {toast && (
        <div
          role="status"
          className="fixed bottom-7 left-1/2 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-full bg-white px-5 py-3 text-center font-black text-black shadow-[0_20px_50px_rgba(0,0,0,.6)] [animation:toastIn_.25s_ease]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function EmptyState({ onNew }) {
  return (
    <div className="rounded-[28px] border border-dashed border-zinc-800 bg-white/[.03] px-6 py-16 text-center">
      <div className="text-6xl">🏋️</div>
      <h3 className="mt-4 text-2xl font-black tracking-tight">Aún no hay entrenamientos</h3>
      <p className="mx-auto mt-2 max-w-sm text-zinc-400">
        Registra el entrenamiento de hoy con todos sus ejercicios y series, y quedará en el
        calendario y en el registro de días.
      </p>
      <button type="button" onClick={onNew} className={`${btnPrimary} mt-6`}>
        ＋ Registrar entrenamiento
      </button>
    </div>
  );
}

function Calendar({ cursor, setCursor, dayMap, selectedDay, onSelect }) {
  const { year, month } = cursor;
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // lunes = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthName = first.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const trainedThisMonth = [...dayMap.keys()].filter(
    (d) => d.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`),
  ).length;

  const move = (delta) => {
    const d = new Date(year, month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <section className="rounded-[28px] border border-white/[.08] bg-white/[.04] p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => move(-1)} aria-label="Mes anterior" className="grid h-10 w-10 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] font-black transition hover:bg-white/[.1]">
          ‹
        </button>
        <div className="text-center">
          <h2 className="text-xl font-black capitalize tracking-tight">{monthName}</h2>
          <p className="text-xs font-bold text-zinc-500">
            {trainedThisMonth} {trainedThisMonth === 1 ? "día entrenado" : "días entrenados"}
          </p>
        </div>
        <button type="button" onClick={() => move(1)} aria-label="Mes siguiente" className="grid h-10 w-10 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] font-black transition hover:bg-white/[.1]">
          ›
        </button>
      </div>

      <div className="mt-5 grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1 text-[11px] font-black uppercase tracking-widest text-zinc-500">
            {d}
          </span>
        ))}
        {cells.map((day, i) => {
          if (!day) return <span key={`empty-${i}`} />;
          const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const trained = dayMap.has(iso);
          const isToday = iso === today();
          const selected = iso === selectedDay;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              aria-label={`${dateLabel(iso, true)}${trained ? ", entrenado" : ""}`}
              aria-pressed={selected}
              className={`relative aspect-square rounded-2xl text-[15px] font-black transition ${
                selected
                  ? "bg-orange-500 text-black shadow-[0_8px_22px_rgba(249,115,22,.35)]"
                  : trained
                    ? "bg-orange-500/15 text-orange-400 hover:bg-orange-500/25"
                    : "text-zinc-400 hover:bg-white/[.07]"
              } ${isToday && !selected ? "ring-2 ring-inset ring-zinc-500" : ""}`}
            >
              {day}
              {trained && (
                <span
                  className={`absolute bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
                    selected ? "bg-black" : "bg-orange-500"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs font-semibold text-zinc-500">
        Toca un día para ver qué hiciste, o para registrar ese entrenamiento.
      </p>
    </section>
  );
}

function DayDetail({ day, date, onEdit, onDelete }) {
  return (
    <section className="rounded-[28px] border border-white/[.08] bg-white/[.04] p-5 sm:p-6">
      <p className="text-[11px] font-black uppercase tracking-[.09em] text-zinc-500">
        {date === today() ? "Hoy" : "Día seleccionado"}
      </p>
      <h2 className="mt-1 text-[22px] font-black capitalize tracking-tight">
        {dateLabel(date, true)}
      </h2>

      {!day ? (
        <div className="py-8 text-center">
          <div className="text-5xl">😴</div>
          <p className="mt-3 font-bold text-zinc-400">Sin entrenamiento este día.</p>
          <button type="button" onClick={onEdit} className={`${btnPrimary} mt-5`}>
            ＋ Registrar este día
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-black/30 px-2 py-2.5">
              <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">Ejercicios</p>
              <p className="mt-0.5 font-black">{day.exercises.length}</p>
            </div>
            <div className="rounded-2xl bg-black/30 px-2 py-2.5">
              <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">Series</p>
              <p className="mt-0.5 font-black">{day.totalSets}</p>
            </div>
            <div className="rounded-2xl bg-black/30 px-2 py-2.5">
              <p className="text-[10px] font-black uppercase tracking-[.08em] text-zinc-500">Volumen</p>
              <p className="mt-0.5 font-black">{fmt(day.volume, 0)} kg</p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {day.exercises.map((ex) => (
              <div key={ex.name} className="rounded-3xl border border-white/[.07] bg-black/25 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-black">{ex.name}</h3>
                  <span className="shrink-0 text-xs font-bold text-zinc-500">{ex.group}</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {ex.sets.map((s, i) => (
                    <span
                      key={s.id}
                      className="rounded-full bg-white/[.07] px-2.5 py-1 text-[13px] font-bold text-zinc-200"
                    >
                      <span className="text-zinc-500">{i + 1}.</span> {fmt(s.weight)} kg × {s.reps}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex gap-2.5">
            <button type="button" onClick={onEdit} className={`${btnPrimary} flex-1`}>
              ✎ Editar entrenamiento
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label="Borrar día"
              className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-2xl border border-red-500/40 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
            >
              🗑
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function DayRow({ day, onOpen, onEdit }) {
  return (
    <article className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[24px] border border-white/[.08] bg-white/[.04] p-5">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 cursor-pointer text-left">
        <h3 className="text-lg font-black capitalize tracking-tight">{dateLabel(day.date, true)}</h3>
        <p className="mt-1 truncate text-sm font-semibold text-zinc-500">
          {day.exercises.map((ex) => ex.name).join(" · ")}
        </p>
      </button>
      <div className="flex items-center gap-2 text-center">
        <span className="rounded-2xl bg-black/30 px-3 py-2 text-sm font-black">
          {day.exercises.length} ej.
        </span>
        <span className="rounded-2xl bg-black/30 px-3 py-2 text-sm font-black">
          {day.totalSets} series
        </span>
        <span className="rounded-2xl bg-black/30 px-3 py-2 text-sm font-black text-orange-400">
          {fmt(day.volume, 0)} kg
        </span>
        <button
          type="button"
          onClick={onEdit}
          aria-label="Editar día"
          className="grid h-10 w-10 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] transition hover:bg-white/[.1]"
        >
          ✎
        </button>
      </div>
    </article>
  );
}

function ExerciseCard({ exercise: ex, open, onToggle }) {
  const progressColor =
    ex.progress > 0 ? "text-emerald-400" : ex.progress < 0 ? "text-red-400" : "text-zinc-500";
  return (
    <article className="overflow-hidden rounded-[28px] border border-white/[.08] bg-gradient-to-b from-white/[.06] to-white/[.03] shadow-[0_20px_44px_rgba(0,0,0,.45)]">
      <button type="button" onClick={onToggle} className="w-full cursor-pointer p-5 text-left sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[21px] font-black tracking-tight">{ex.name}</h3>
            <p className="mt-1 text-sm font-semibold text-zinc-500">
              {ex.group} · {ex.sessions} {ex.sessions === 1 ? "día" : "días"} · último{" "}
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
            <div key={s.id} className="flex items-center gap-3 border-b border-white/[.05] py-3 last:border-0">
              <span className="w-16 shrink-0 text-sm font-bold text-zinc-500">{dateLabel(s.date)}</span>
              <span className="text-sm font-bold text-zinc-500">Serie {s.set || 1}</span>
              <span className="font-black">
                {fmt(s.weight)} kg <span className="font-semibold text-zinc-500">× {s.reps} reps</span>
              </span>
              {s.weight === ex.pr && <span title="Récord personal">🏆</span>}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Modal({ title, hint, onClose, children, wide = false }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 backdrop-blur-sm [animation:fadeIn_.2s_ease] sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[94vh] w-full overflow-y-auto rounded-[26px] border border-zinc-700 bg-zinc-950 p-5 shadow-[0_40px_100px_rgba(0,0,0,.85)] [animation:rise_.28s_ease] sm:p-7 ${
          wide ? "max-w-[760px]" : "max-w-[560px]"
        }`}
      >
        <h2 className="text-[25px] font-black tracking-[-.025em]">{title}</h2>
        <p className="mt-1 text-sm text-zinc-400">{hint}</p>
        {children}
      </div>
    </div>
  );
}

function emptyExercise() {
  return {
    name: "",
    group: "Pecho",
    sets: Array.from({ length: 4 }, () => ({ weight: "", reps: "" })),
  };
}

function DayForm({ date: initialDate, initial, knownExercises, lastDay, onClose, onSave }) {
  const [date, setDate] = useState(initialDate);
  const [exercises, setExercises] = useState(() =>
    initial && initial.length ? initial : [emptyExercise()],
  );
  const [error, setError] = useState("");

  const updateExercise = (i, patch) =>
    setExercises((prev) => prev.map((ex, j) => (j === i ? { ...ex, ...patch } : ex)));
  const updateSet = (i, k, field, value) =>
    setExercises((prev) =>
      prev.map((ex, j) =>
        j === i
          ? { ...ex, sets: ex.sets.map((s, n) => (n === k ? { ...s, [field]: value } : s)) }
          : ex,
      ),
    );

  const copyLastDay = () => {
    if (!lastDay) return;
    setExercises(
      lastDay.exercises.map((ex) => ({
        name: ex.name,
        group: ex.group,
        sets: ex.sets.map((s) => ({ weight: String(s.weight), reps: String(s.reps) })),
      })),
    );
  };

  const submit = (e) => {
    e.preventDefault();
    const cleaned = [];
    for (const ex of exercises) {
      if (!ex.name.trim()) continue;
      const sets = ex.sets
        .map((s) => ({
          weight: parseFloat(String(s.weight).replace(",", ".")),
          reps: parseInt(s.reps, 10),
        }))
        .filter((s) => s.weight > 0 && s.reps > 0);
      if (sets.length) cleaned.push({ name: ex.name, group: ex.group, sets });
    }
    if (!date) return setError("Elige la fecha del entrenamiento.");
    if (!cleaned.length)
      return setError("Añade al menos un ejercicio con una serie completa (kg y repeticiones).");
    onSave(date, cleaned);
  };

  return (
    <Modal
      wide
      title={initial ? "Editar entrenamiento" : "Registrar entrenamiento"}
      hint="Todos los ejercicios del día, cada uno con sus series, kilos y repeticiones."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[190px] flex-1">
            <label htmlFor="day-date" className={labelCls}>
              Fecha
            </label>
            <input
              id="day-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={fieldCls}
            />
          </div>
          {lastDay && !initial && (
            <button type="button" onClick={copyLastDay} className={btnGhost}>
              ⧉ Copiar último entrenamiento ({dateLabel(lastDay.date)})
            </button>
          )}
        </div>

        <datalist id="exercise-names">
          {knownExercises.map((ex) => (
            <option key={ex.name} value={ex.name} />
          ))}
        </datalist>

        <div className="mt-6 space-y-4">
          {exercises.map((ex, i) => {
            const known = knownExercises.find(
              (k) => k.name.toLowerCase() === ex.name.trim().toLowerCase(),
            );
            return (
              <fieldset
                key={i}
                className="rounded-3xl border border-white/[.09] bg-white/[.03] p-4 sm:p-5"
              >
                <div className="flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`ex-name-${i}`} className="text-xs font-black uppercase tracking-[.07em] text-zinc-400">
                      Ejercicio {i + 1}
                    </label>
                    <input
                      id={`ex-name-${i}`}
                      value={ex.name}
                      onChange={(e) => updateExercise(i, { name: e.target.value })}
                      list="exercise-names"
                      placeholder="Ej.: Press banca"
                      autoComplete="off"
                      className={fieldCls}
                    />
                    {known && (
                      <p className="mt-2 text-[13px] font-semibold text-zinc-500">
                        Récord: <span className="text-orange-500">{fmt(known.pr)} kg</span> ·{" "}
                        {known.sessions} días entrenado
                      </p>
                    )}
                  </div>
                  {exercises.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setExercises((prev) => prev.filter((_, j) => j !== i))}
                      aria-label="Quitar ejercicio"
                      className="mt-7 grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] text-zinc-400 transition hover:border-red-500/40 hover:text-red-300"
                    >
                      🗑
                    </button>
                  )}
                </div>

                {!known && ex.name.trim() && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {GROUPS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => updateExercise(i, { group: g })}
                        aria-pressed={ex.group === g}
                        className={`rounded-full px-3 py-1.5 text-[13px] font-bold transition ${
                          ex.group === g
                            ? "bg-white text-black"
                            : "border border-zinc-800 bg-white/[.05] text-zinc-400 hover:text-zinc-50"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-2">
                  <div className="grid grid-cols-[52px_1fr_1fr_40px] items-center gap-2 text-[11px] font-black uppercase tracking-[.07em] text-zinc-500">
                    <span>Serie</span>
                    <span>Kilos</span>
                    <span>Reps</span>
                    <span />
                  </div>
                  {ex.sets.map((set, k) => (
                    <div key={k} className="grid grid-cols-[52px_1fr_1fr_40px] items-center gap-2">
                      <span className="grid h-11 place-items-center rounded-2xl bg-black/40 font-black text-orange-500">
                        {k + 1}
                      </span>
                      <input
                        value={set.weight}
                        onChange={(e) => updateSet(i, k, "weight", e.target.value)}
                        inputMode="decimal"
                        placeholder="kg"
                        aria-label={`Ejercicio ${i + 1}, serie ${k + 1}, kilos`}
                        className="h-11 w-full rounded-2xl border border-zinc-800 bg-zinc-900 px-3 text-base font-bold outline-none transition placeholder:font-normal placeholder:text-zinc-600 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15"
                      />
                      <input
                        value={set.reps}
                        onChange={(e) => updateSet(i, k, "reps", e.target.value)}
                        inputMode="numeric"
                        placeholder="reps"
                        aria-label={`Ejercicio ${i + 1}, serie ${k + 1}, repeticiones`}
                        className="h-11 w-full rounded-2xl border border-zinc-800 bg-zinc-900 px-3 text-base font-bold outline-none transition placeholder:font-normal placeholder:text-zinc-600 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateExercise(i, { sets: ex.sets.filter((_, n) => n !== k) })
                        }
                        disabled={ex.sets.length === 1}
                        aria-label="Quitar serie"
                        className="grid h-10 w-10 place-items-center rounded-xl border border-zinc-800 bg-white/[.04] text-zinc-400 transition enabled:hover:border-red-500/40 enabled:hover:text-red-300 disabled:opacity-30"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const last = ex.sets[ex.sets.length - 1];
                      updateExercise(i, { sets: [...ex.sets, { ...last }] });
                    }}
                    className="text-sm font-black text-orange-500 transition hover:text-orange-400"
                  >
                    ＋ Añadir serie
                  </button>
                </div>
              </fieldset>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setExercises((prev) => [...prev, emptyExercise()])}
          className="mt-4 w-full rounded-3xl border border-dashed border-zinc-700 bg-white/[.02] py-4 font-black text-zinc-300 transition hover:border-orange-500/60 hover:text-orange-400"
        >
          ＋ Añadir otro ejercicio
        </button>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-300">
            {error}
          </p>
        )}

        <div className="mt-7 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className={btnGhost}>
            Cancelar
          </button>
          <button type="submit" className={btnPrimary}>
            Guardar entrenamiento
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
          <button type="button" onClick={onClose} className={btnGhost}>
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
