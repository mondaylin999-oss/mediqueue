export type Token = {
  id: string;
  number: number;
  code: string;
  patientName: string;
  phone: string;
  reason: string;
  status: "waiting" | "serving" | "served" | "skipped";
  issuedAt: string;
  calledAt: string | null;
  closedAt: string | null;
};

export type QueueSnapshot = {
  clinic: { name: string; township: string; defaultConsultMinutes: number };
  nowServing: Token | null;
  waiting: Token[];
  skipped: Token[];
  recentServed: Token[];
  avgConsultMinutes: number;
  stats: {
    patientsServed: number;
    waiting: number;
    skipped: number;
    averageWaitMinutes: number;
    averageConsultMinutes: number;
    peakHour: number | null;
    peakIssued: number;
    hours: Array<{ hour: number; issued: number; served: number }>;
  };
};

export type PatientView = {
  clinic: { name: string; township: string };
  token: Token;
  nowServing: number | null;
  peopleAhead: number;
  estimatedWaitMinutes: number;
  avgConsultMinutes: number;
};
