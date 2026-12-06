import { classSpec } from "./classDiagram";
import { ganttSpec } from "./gantt";
import type { DiagramKind, MermaidSpec } from "./model";
import { pieSpec } from "./pie";
import { sequenceSpec } from "./sequence";
import { stateSpec } from "./state";

export * from "./model";

const SPECS: Partial<Record<DiagramKind, MermaidSpec>> = {
  sequence: sequenceSpec,
  class: classSpec,
  state: stateSpec,
  gantt: ganttSpec,
  pie: pieSpec,
};

export function specFor(kind: DiagramKind): MermaidSpec | null {
  return SPECS[kind] ?? null;
}

export { classSpec, ganttSpec, pieSpec, sequenceSpec, stateSpec };
