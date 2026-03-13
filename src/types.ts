export interface Identity {
  id: string;
  name: string;
  tier: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  lore: string;
  favor: { [npc: string]: number };
  skill: string;
  bloodline?: string; // For Epic+
  hidden_power?: string; // For Epic+
  hidden_identity?: string; // For Epic+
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

export interface GameState {
  affinity: { [npc: string]: number };
  history: string[];
}
