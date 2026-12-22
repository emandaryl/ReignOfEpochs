import { BUILDING_DEFINITIONS, UNIT_DEFINITIONS, type BuildOrder, type RecruitOrder } from "@roe/core";

interface BuildQueueProps {
  title: string;
  orders: BuildOrder[];
  nowTick: number;
  buildSpeedPercent?: number;
  emptyText?: string;
  compact?: boolean;
  onCancel: (orderId: string) => void;
}

export function BuildQueueCard({
  title,
  orders,
  nowTick,
  buildSpeedPercent,
  emptyText,
  compact,
  onCancel,
}: BuildQueueProps) {
  return (
    <div className="card">
      <div className="row-between">
        <h4>{title} ({orders.length})</h4>
        {typeof buildSpeedPercent === "number" && (
          <span className="badge">Speed {buildSpeedPercent}%</span>
        )}
      </div>
      {orders.length === 0 ? (
        emptyText ? <p>{emptyText}</p> : null
      ) : (
        orders.map((q) => {
          const totalMs = Math.max(1, q.finishesAt - q.startedAt);
          const pct = Math.max(0, Math.min(100, Math.round(((nowTick - q.startedAt) / totalMs) * 100)));
          const remSec = Math.max(0, Math.ceil((q.finishesAt - nowTick) / 1000));
          return (
            <div key={q.id} className="queue-item">
              <div className="row-between">
                <span>
                  <strong>{BUILDING_DEFINITIONS[q.buildingType].name}</strong> → Lv.{q.targetLevel}
                </span>
                <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                  <span className="badge">{pct}% · {remSec}s</span>
                  <button
                    type="button"
                    className="danger"
                    style={{ padding: compact ? "1px 5px" : "2px 8px", fontSize: compact ? 10 : 11 }}
                    onClick={() => onCancel(q.id)}
                  >
                    {compact ? "✕" : "Cancel"}
                  </button>
                </span>
              </div>
              <div className="queue-bar-track">
                <div className="queue-bar-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

interface RecruitQueueProps {
  title: string;
  orders: RecruitOrder[];
  nowTick: number;
  emptyText?: string;
  compact?: boolean;
  onCancel: (orderId: string) => void;
}

export function RecruitQueueCard({
  title,
  orders,
  nowTick,
  emptyText,
  compact,
  onCancel,
}: RecruitQueueProps) {
  return (
    <div className="card">
      <h4>{title} ({orders.length})</h4>
      {orders.length === 0 ? (
        emptyText ? <p>{emptyText}</p> : null
      ) : (
        orders.map((q) => {
          const totalMs = Math.max(1, q.finishesAt - q.startedAt);
          const pct = Math.max(0, Math.min(100, Math.round(((nowTick - q.startedAt) / totalMs) * 100)));
          const remSec = Math.max(0, Math.ceil((q.finishesAt - nowTick) / 1000));
          return (
            <div key={q.id} className="queue-item">
              <div className="row-between">
                <span>
                  <strong>{q.quantity} × {UNIT_DEFINITIONS[q.unitId].name}</strong>
                </span>
                <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                  <span className="badge">{pct}% · {remSec}s</span>
                  <button
                    type="button"
                    className="danger"
                    style={{ padding: compact ? "1px 5px" : "2px 8px", fontSize: compact ? 10 : 11 }}
                    onClick={() => onCancel(q.id)}
                  >
                    {compact ? "✕" : "Cancel"}
                  </button>
                </span>
              </div>
              <div className="queue-bar-track">
                <div className="queue-bar-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
