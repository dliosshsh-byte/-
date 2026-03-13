export interface Identity {
  id: string;
  name: string; // Real Name
  identity_title: string; // Current Identity Title (e.g. "Batman", "GCPD Detective")
  tier: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  lore: string;
  bio: string;
  age: number;
  appearance: {
    hair: string;
    eyes: string;
    score: number;
    description: string;
  };
  relatives: string[];
  surface_identity: string;
  hidden_identity?: string;
  favor: { [npc: string]: number };
  skill: string;
  bloodline?: string; // For Epic+
  hidden_power?: string; // For Epic+
  avatar_url?: string;
}

export interface Task {
  title: string;
  description: string;
  status: 'ACTIVE' | 'COMPLETED' | 'FAILED';
  reward?: string;
}

export interface LoopState {
  user_email: string;
  mode: 'Normal' | 'Nightmare';
  identity_id: string;
  identity_name: string;
  identity_tier: string;
  health: number;
  max_health: number;
  day: number;
  location: string;
  reputation: number;
  state_json: string; // Contains affinity, history, etc.
}

export interface Imprint {
  npc_name: string;
  affinity_level: number;
  unlocked: boolean;
}

export interface Achievement {
  title: string;
  description: string;
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary';
  unlocked_at?: string;
}

export interface EventHistory {
  id: number;
  day_range: string;
  summary: string;
  created_at: string;
}

export interface SealedArchive {
  id: number;
  mode: 'Normal' | 'Nightmare';
  identity_name: string;
  death_day: number;
  world_impact: string;
  state_json: string;
  created_at: string;
}

export interface GameState {
  affinity: { [npc: string]: number };
  history: string[];
  reputation: number;
  eventHistory: EventHistory[];
}
