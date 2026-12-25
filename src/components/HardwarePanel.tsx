import { cleanGpuName } from "../format";
import type { HardwareSnapshot, SoftwareSnapshot } from "../types";

const OS_LABEL: Record<string, string> = {
  Windows: "Windows",
  Linux: "Linux",
  Darwin: "macOS",
};

const VENDOR_LABEL: Record<string, string> = {
  NVIDIA: "NVIDIA",
  AMD: "AMD",
  Intel: "Intel",
  Apple: "Apple",
  Other: "Desconocido",
};

export default function HardwarePanel({
  hw,
  sw,
  onRescan,
  scanning,
}: {
  hw: HardwareSnapshot;
  sw: SoftwareSnapshot | null;
  onRescan: () => void;
  scanning: boolean;
}) {
  const gpu = hw.gpus[0];

  return (
    <aside className="panel">
      <div className="panel-head">
        <h2>Lectura de hardware</h2>
        <button className="rescan" onClick={onRescan} disabled={scanning}>
          {scanning ? "Leyendo…" : "Repetir lectura"}
        </button>
      </div>

      <div className="panel-os">
        <span className="panel-os-name">{OS_LABEL[hw.os] ?? hw.os}</span>
        <span className="panel-os-detail">
          {hw.os_pretty} · {hw.arch}
        </span>
      </div>

      <section className="panel-section">
        <h3>Procesador</h3>
        <p className="panel-entity-name">{hw.cpu_name}</p>
        <div className="panel-stat-row">
          <div className="panel-stat">
            <span className="panel-stat-label">Núcleos</span>
            <span className="panel-stat-value">{hw.cores}</span>
          </div>
          <div className="panel-stat">
            <span className="panel-stat-label">Hilos</span>
            <span className="panel-stat-value">{hw.threads}</span>
          </div>
          <div className="panel-stat">
            <span className="panel-stat-label">AVX2</span>
            <span className={`panel-stat-value${hw.has_avx2 ? "" : " panel-stat-value--muted"}`}>
              {hw.has_avx2 ? "Sí" : "No"}
            </span>
          </div>
        </div>
      </section>

      <section className="panel-section">
        <h3>Memoria</h3>
        <div className="panel-stat-row">
          <div className="panel-stat">
            <span className="panel-stat-label">RAM usable</span>
            <span className="panel-stat-value panel-stat-value--big">
              {hw.ram.toFixed(1)}
              <span className="panel-stat-unit">GB</span>
            </span>
          </div>
          <div className="panel-stat">
            <span className="panel-stat-label">Disco libre</span>
            <span className="panel-stat-value panel-stat-value--big">
              {hw.free_disk.toFixed(0)}
              <span className="panel-stat-unit">GB</span>
            </span>
          </div>
        </div>
        {hw.ram_installed > hw.ram + 0.1 && !hw.is_apple_silicon && (
          <p className="panel-note">
            RAM física instalada: {hw.ram_installed.toFixed(1)} GB (parte queda reservada para video integrado o firmware).
          </p>
        )}
      </section>

      <section className="panel-section">
        <h3>{hw.gpus.length > 1 ? "Gráficas" : "Gráfica"}</h3>
        {hw.gpus.map((g, i) => (
          <div className="panel-gpu" key={i}>
            <p className="panel-entity-name">{cleanGpuName(g.name)}</p>
            <div className="panel-stat-row">
              <div className="panel-stat">
                <span className="panel-stat-label">VRAM</span>
                <span className={`panel-stat-value${g.unified ? " panel-stat-value--muted" : ""}`}>
                  {g.unified ? "—" : g.vram.toFixed(1)}
                  {!g.unified && <span className="panel-stat-unit">GB</span>}
                </span>
              </div>
              <div className="panel-stat">
                <span className="panel-stat-label">Fabricante</span>
                <span className="panel-stat-value panel-stat-value--text">{VENDOR_LABEL[g.vendor] ?? g.vendor}</span>
              </div>
              <div className="panel-stat">
                <span className="panel-stat-label">Memoria</span>
                <span className={`panel-stat-value panel-stat-value--text${g.unified ? " panel-stat-value--muted" : ""}`}>
                  {g.unified ? "Compartida" : "Dedicada"}
                </span>
              </div>
              {g.driver_version && (
                <div className="panel-stat">
                  <span className="panel-stat-label">Driver</span>
                  <span className="panel-stat-value panel-stat-value--text">{g.driver_version}</span>
                </div>
              )}
            </div>
            {gpu === g && g.unified && (
              <p className="panel-note">
                {hw.is_apple_silicon
                  ? "Memoria unificada: comparte la RAM del sistema con la GPU."
                  : "Gráfica integrada: no tiene VRAM propia, usa la RAM del sistema."}
              </p>
            )}
          </div>
        ))}
      </section>

      {sw && (
        <section className="panel-section">
          <h3>Software</h3>
          <div className="panel-stat-row">
            <div className="panel-stat">
              <span className="panel-stat-label">CUDA</span>
              <span className={`panel-stat-value panel-stat-value--text${sw.cuda_available ? "" : " panel-stat-value--muted"}`}>
                {sw.cuda_available ? sw.cuda_driver_version ?? "Sí" : "No detectado"}
              </span>
            </div>
            <div className="panel-stat">
              <span className="panel-stat-label">ROCm</span>
              <span className={`panel-stat-value panel-stat-value--text${sw.rocm_available ? "" : " panel-stat-value--muted"}`}>
                {sw.rocm_available ? sw.rocm_version ?? "Sí" : "No detectado"}
              </span>
            </div>
            <div className="panel-stat">
              <span className="panel-stat-label">Compiladores</span>
              <span className={`panel-stat-value panel-stat-value--text${sw.compilers.length ? "" : " panel-stat-value--muted"}`}>
                {sw.compilers.length ? sw.compilers.join(", ") : "Ninguno"}
              </span>
            </div>
          </div>
          {sw.cuda_toolkit_version && <p className="panel-note">CUDA Toolkit (nvcc): {sw.cuda_toolkit_version}</p>}
        </section>
      )}
    </aside>
  );
}
