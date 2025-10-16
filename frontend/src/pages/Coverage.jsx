import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../context/ToastContext";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";

export default function Coverage() {
  const { id: projectId } = useParams();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState(null);
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const { data } = await api.get("/api/reports/coverage/metrics", {
          params: { projectId },
        });
        setProject(data?.data?.project || null);
        setMetrics(data?.data?.metrics || null);
      } catch (e) {
        toast.error("No se pudieron cargar las métricas de cobertura");
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId, toast]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-64 bg-gray-200 rounded" />
          <div className="h-24 w-full bg-gray-100 rounded" />
          <div className="h-64 w-full bg-gray-100 rounded" />
        </div>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-semibold">
            Cobertura {project ? `· ${project.name}` : ""}
          </h1>
          <Link to={`/projects/${projectId}/reports`} className="underline">
            Ver reportes
          </Link>
        </div>
        <div className="rounded-xl border p-6 text-center">
          <div className="text-gray-700">Aún no hay datos suficientes.</div>
          <div className="text-sm text-gray-500 mt-2">
            Crea requisitos, pruebas y vínculos para ver métricas.
          </div>
        </div>
      </div>
    );
  }

  const t = metrics.totals || {};
  const byPriority = metrics.byPriority || [];
  const reqStatus = metrics.requirementStatus || [];
  const testStatus = metrics.testStatus || [];

  const pieData = [
    { name: "Con vínculos", value: t.requirementsWithLinks || 0 },
    {
      name: "Sin vínculos",
      value: Math.max(
        0,
        (t.requirements || 0) - (t.requirementsWithLinks || 0)
      ),
    },
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">
          Cobertura {project ? `· ${project.name}` : ""}
        </h1>
        <div className="flex gap-2">
          <Link
            to={`/projects/${projectId}/reports`}
            className="px-3 py-1.5 text-sm rounded border"
          >
            Reportes
          </Link>
          <Link
            to={`/projects/${projectId}/matrix`}
            className="px-3 py-1.5 text-sm rounded border"
          >
            Matriz
          </Link>
        </div>
      </div>

      {/* Cards resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <CardStat
          title="Requisitos"
          value={t.requirements ?? 0}
          subtitle="Totales"
        />
        <CardStat
          title="Vinculados"
          value={t.requirementsWithLinks ?? 0}
          subtitle={`${t.coveragePercent ?? 0}% cobertura`}
        />
        <CardStat
          title="Vinculados (tests PASSED)"
          value={t.requirementsWithPassed ?? 0}
          subtitle={`${t.passedCoveragePercent ?? 0}% passed`}
        />
        <CardStat
          title="Relación vínculos"
          value={`${t.coveragePercent ?? 0}%`}
          subtitle="(links / total)"
        />
      </div>

      {/* Pie: cobertura vs no cobertura */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border p-4">
          <h3 className="font-medium mb-3">Cobertura de requisitos</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={100}
                  label
                >
                  {pieData.map((_, i) => (
                    <Cell key={i} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Barras: cobertura por prioridad */}
        <div className="rounded-xl border p-4">
          <h3 className="font-medium mb-3">Cobertura por prioridad (%)</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byPriority}>
                <XAxis dataKey="priority" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="coveragePercent" name="Con vínculos" />
                <Bar dataKey="passedCoveragePercent" name="Con tests PASSED" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Barras: estados de requisitos y pruebas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border p-4">
          <h3 className="font-medium mb-3">Requisitos por estado</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reqStatus}>
                <XAxis dataKey="status" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Requisitos" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border p-4">
          <h3 className="font-medium mb-3">Pruebas por estado</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={testStatus}>
                <XAxis dataKey="status" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Pruebas" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

function CardStat({ title, value, subtitle }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-sm text-gray-500">{title}</div>
      <div className="text-2xl font-semibold">{value}</div>
      {subtitle ? (
        <div className="text-xs text-gray-500 mt-1">{subtitle}</div>
      ) : null}
    </div>
  );
}
