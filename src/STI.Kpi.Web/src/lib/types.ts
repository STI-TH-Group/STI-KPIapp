import type { Rag, Rules } from '../features/scoring.ts';
export type Named = { th: string; en: string };
export type Unit = Named & { id: number; code: string; level: 'company' | 'division' | 'team'; parent: string | null; canRead: boolean; canEnter: boolean; owns: boolean; canReview: boolean; hasKpis: boolean };
export type Period = { id: number; kind: 'month' | 'quarter' | 'year'; seq: number; status: 'planned' | 'open' | 'closed' | 'locked'; due: string | null };
export type Meta = {
  me: { username: string; fullName: string; authType: string; isAdmin: boolean; isLocal: boolean; isExec: boolean; isCouncil: boolean; canApprove: boolean; canDecideBase: boolean };
  cycle: number; cycleStatus: string; cycles: number[]; today: string; isDemo: boolean; rules: Rules; openMonth: number | null; lastClosed: number | null;
  periods: Period[]; strategies: (Named & { id: number; code: string })[]; units: Unit[]; pending: number; late: number;
};
export type BoardKpi = Named & { id: number; code: string; unit: string; layer: string; orgUnit: string; strategy: string | null; value: number | null; target: number | null; rag: Rag | null };
export type Board = {
  month: number; status: string; due: string | null; counts: { green: number; amber: number; red: number; none: number }; sent: number; teamCount: number;
  kpis: BoardKpi[]; teams: { code: string; sent: boolean; overdue: boolean; score: number | null }[];
};
export type KpiRow = Named & {
  id: number; code: string; orgUnit: string; unit: string; direction: string; aggregation: string; source: string; status: string; layer: string; strategy: string | null; parentCode: string | null;
  baseline: number | null; target: number | null; targetLow: number | null; targetHigh: number | null; weight: number | null; hasMilestones: boolean; updatedAt: string;
};
export type KpiDetail = {
  kpi: KpiRow; definition: string | null; formula: string | null; createdBy: string; parentKpiId: number | null; canApprove: boolean; canEdit: boolean; milestones: number[] | null;
  chain: { id: number; code: string }[]; months: { month: number; value: number | null; target: number | null; achievement: number | null; rag: Rag | null; comment: string | null }[];
  targets: { version: number; target: number | null; weight: number | null; approvedBy: string; approvedAt: string }[];
  files: { id: number; name: string; month: number }[] | null; history: { at: string; user: string | null; action: string; note: string | null }[];
};
export type EntryRow = Named & {
  id: number; code: string; unit: string; direction: string; source: string; target: number | null; targetLow: number | null; targetHigh: number | null; hasMilestones: boolean; previous: number | null;
  value: number | null; comment: string | null; editable: boolean; files: { id: number; name: string }[];
};
export type Entry = { unit: string; month: number; status: string; sent: boolean; due: string | null; canEnter: boolean; editable: boolean; rows: EntryRow[]; teams: { code: string; sent: boolean }[] };
export type Review = {
  stage: 'draft' | 'sent' | 'signed'; ready: boolean; highlights: string | null; issues: string | null; ownerCan: boolean; reviewerCan: boolean; canAddAction: boolean; canCloseAction: boolean; canRequestChange: boolean;
  rows: (Named & { id: number; code: string; value: number | null; target: number | null; achievement: number | null; rag: Rag | null; system: number | null; self: number | null; reviewer: number | null; weight: number })[];
  score: number | null; actions: { id: number; action: string; ownerName: string | null; dueOn: string | null; status: string; quarter: number }[];
  changes: { id: number; kpi: string; fromTarget: number | null; toTarget: number | null; reason: string; status: string; canDecide: boolean }[]; stages: Record<string, string>;
};
export type YearEnd = {
  ready: boolean; preview: boolean; signed: number; note: string | null; signers: (string | null)[]; canEdit: boolean; canSign: boolean; strategies: { code: string; score: number | null }[];
  rows: (Named & { id: number; code: string; value: number | null; target: number | null; achievement: number | null; rag: Rag | null; score: number | null; decision: string })[]; score: number | null;
};
export type BaseDetail = Named & { c: string; d: string; tTh: string; tEn: string; how: string; f: string; since: string; b25: string; m: string[]; fl: string[]; v: (number | null)[]; rule: [string, number] | 'pass' | null; st: 'met' | 'mix' | 'miss' | 'none'; sTh: string; sEn: string; lk: string[]; dec0: string; obs: string };
export type BaseKpi = BaseDetail & { dec: string };
export type BaseData = { goals: (Named & { s: string; tTh: string; tEn: string; p?: string; by: string[] })[]; gaps: [string, string, string][]; depts: (Named & { id: string; sth: string; sen: string })[]; kpis: { code: string; decision: string; detail: BaseDetail }[] };
