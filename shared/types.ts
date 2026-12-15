// Shared contract between the game server, the clients and the orchestrator.
// Change this file only after telling your teammate.

export type Phase = 'lobby' | 'submit' | 'build' | 'merge'; // SCOPE §8c: no vote, every request built
export type NodeStatus =
  | 'queued' | 'building' | 'scanning' | 'ready'
  | 'broken'   // built, but the app failed its health check (amber)
  | 'failed'   // agent error or timeout
  | 'pruned' | 'merged'; // merged = picked as the live app (/preview/main/)
export type Counts = { high: number; medium: number; low: number };

export interface Room {
  code: string;               // 4 letters, shown under the QR
  phase: Phase;
  phaseEndsAt: number | null; // epoch ms; clients render the countdown
  round: number;
  parentId: string;           // node this round extends
  nodes: Record<string, TreeNode>;
  submissions: Record<string, Submission>;
  players: Record<string, Player>;
}

export interface Player { id: string; name: string } // id kept in phone localStorage

export interface Submission {
  id: string; round: number; playerId: string;
  text: string; voterIds: string[]; hidden: boolean;
}

export interface TreeNode {
  id: string; parentId: string | null; round: number;
  prompt: string; playerId: string | null; playerName: string;
  status: NodeStatus;
  branch: string;             // node/<id>
  commitSha?: string;
  sandboxId?: string; previewUrl?: string; paused: boolean;
  ticker: string[];           // last 20 agent steps
  // code/deps count the whole tree; newCode/newDeps only what this node introduced (drives color)
  snyk?: { code: Counts; deps: Counts; newCode: Counts; newDeps: Counts; depsScanned: boolean; issues: Issue[] };
  provenance?: Provenance;
  memory?: { recalled: Memory[]; applied?: string }; // recalled before building (🧠 lines) + lesson applied
  votes?: number;             // votes its idea got in the vote phase
  keepVoterIds?: string[];    // review phase: players who voted to keep this fork
  startedAt?: number; finishedAt?: number;
}

// One remembered lesson from earlier rounds.
export interface Memory {
  text: string;
  source: 'round' | 'checkpoint' | 'snyk';
  ref?: string;               // node id or Entire checkpoint id
}

export interface Issue {
  source: 'code' | 'deps';
  severity: 'high' | 'medium' | 'low';
  title: string; file?: string; line?: number;
  blame?: { stepIndex: number; summary: string }; // agent step that wrote it
  introduced?: boolean;       // true if on a line this node added/changed; false = inherited
}

export interface Provenance {
  sessionId?: string; model: string; tokens?: number;
  filesChanged: string[];
  steps: { tool: string; file?: string; summary: string }[];
  explain?: string;           // `entire checkpoint explain HEAD --short` output
  checkpointId?: string;
  memory?: { recalled: Memory[]; applied?: string };
}

export interface Orchestrator {
  build(
    job: { nodeId: string; parentSha: string; prompt: string },
    emit: (e: BuildEvent) => void,
  ): Promise<void>;
  pause(nodeId: string): Promise<void>;
  resume(nodeId: string): Promise<string>; // fresh preview URL
  kill(nodeId: string): Promise<void>;
}

export type BuildEvent =
  | { type: 'status'; nodeId: string; status: NodeStatus }
  | { type: 'tick'; nodeId: string; line: string }
  | { type: 'memory'; nodeId: string; recalled: Memory[] }
  | { type: 'result'; nodeId: string; commitSha: string; previewUrl: string;
      snyk: TreeNode['snyk']; provenance: Provenance };
