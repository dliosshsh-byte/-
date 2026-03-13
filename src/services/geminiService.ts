import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface GameEvent {
  description: string;
  choices: {
    text: string;
    impact: string;
    alignment: 'Good' | 'Evil' | 'Chaotic';
  }[];
  npcAffinityChanges?: { [npc: string]: number };
  healthChange?: number;
  newLocation?: string;
  achievement?: { title: string; description: string; rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' };
  task?: { title: string; description: string; reward?: string };
}

export const generateEvent = async (
  mode: string,
  identity: any,
  day: number,
  location: string,
  history: string[],
  imprints: string[]
): Promise<GameEvent> => {
  const prompt = `
    You are the Game Master for a DC Multiverse Roguelike RPG.
    Current Mode: ${mode}
    Player Identity: ${identity.name} (${identity.tier}) - ${identity.lore}
    Current Day: ${day}
    Current Location: ${location}
    Unlocked NPC Imprints (Memory Inheritance): ${imprints.join(", ")}
    Recent History: ${history.slice(-3).join(" -> ")}

    Generate a narrative event for the player in Chinese (Simplified). 
    If they have imprints, the relevant NPC should recognize them or feel a strange connection.
    The event should be immersive, consistent with DC lore, and offer 3 meaningful choices.
    The choices MUST be categorized into: 「善倾向」(Good), 「恶倾向」(Evil), and 「混沌倾向」(Chaotic).
    If the player's current situation or recent history warrants a special recognition (e.g. surviving a major battle, making a heroic sacrifice, discovering a deep secret), you can optionally include an "achievement" object in the response.
    If a new goal or mission arises, you can optionally include a "task" object.

    Return the response in JSON format. All text fields (description, choices.text, choices.impact, newLocation, achievement.title, achievement.description, task.title, task.description) must be in Chinese.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          choices: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                impact: { type: Type.STRING },
                alignment: { type: Type.STRING, enum: ["Good", "Evil", "Chaotic"] }
              },
              required: ["text", "impact", "alignment"]
            }
          },
          npcAffinityChanges: {
            type: Type.OBJECT,
            additionalProperties: { type: Type.NUMBER }
          },
          healthChange: { type: Type.NUMBER },
          newLocation: { type: Type.STRING },
          achievement: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              rarity: { type: Type.STRING, enum: ["Common", "Rare", "Epic", "Legendary"] }
            },
            required: ["title", "description", "rarity"]
          },
          task: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              reward: { type: Type.STRING }
            },
            required: ["title", "description"]
          }
        },
        required: ["description", "choices"]
      }
    }
  });

  return JSON.parse(response.text || "{}");
};

export const generateIdentity = async (tier: string): Promise<any> => {
  const prompt = `
    Generate a unique DC Universe identity card for a Roguelike game.
    Tier: ${tier}
    Requirements:
    - Common: Civilian/Low-level (e.g. GCPD Rookie, Daily Planet Intern, Arkham Guard)
    - Uncommon: Specialist/Minor Meta (e.g. Star Labs Tech, League of Assassins Initiate, GCPD Detective)
    - Rare: Notable Meta-human/Anti-hero (e.g. Red Hood's Informant, Amazonian Outcast, Speed Force Sensitive)
    - Epic: High-level parallel existence or Bloodline character. 
      * MUST include "bloodline" (e.g. Wayne Family, Kryptonian, Demon's Head Heir).
      * MUST include "hidden_identity" or "hidden_power" (e.g. "Secretly a Martian Manhunter survivor", "Possesses the Anti-Life Equation fragment").
      * These should trigger specific narrative hooks like "身世之谜" (Mystery of Origin).
    - Legendary: Dark Multiverse corrupted hero or cosmic entity.

    Return JSON with: name, lore, favor (initial affinity with key NPCs), skill (one core skill).
    For Epic and Legendary, also include: bloodline, hidden_power, hidden_identity.
    All text fields (name, lore, skill, bloodline, hidden_power, hidden_identity) must be in Chinese (Simplified).
    Ensure high variety and randomness. Do not repeat previous archetypes like "Talon King" unless necessary.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          lore: { type: Type.STRING },
          favor: { 
            type: Type.OBJECT,
            additionalProperties: { type: Type.NUMBER }
          },
          skill: { type: Type.STRING },
          bloodline: { type: Type.STRING },
          hidden_power: { type: Type.STRING },
          hidden_identity: { type: Type.STRING }
        },
        required: ["name", "lore", "favor", "skill"]
      }
    }
  });

  return { ...JSON.parse(response.text || "{}"), tier, id: Math.random().toString(36).substr(2, 9) };
};

export interface InteractionResult {
  npcResponse: string;
  impactSummary: string;
  npcAffinityChange?: number;
  healthChange?: number;
  plotFlags?: { [key: string]: any };
  achievement?: { title: string; description: string; rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' };
  choices?: { text: string; action: string }[];
  task?: { title: string; description: string; reward?: string };
}

export const interactWithNPC = async (
  npcName: string,
  playerAction: string,
  mode: string,
  identity: any,
  day: number,
  location: string,
  history: string[],
  imprints: string[],
  affinity: number
): Promise<InteractionResult> => {
  const prompt = `
    You are the NPC ${npcName} in a DC Multiverse Roguelike RPG.
    Current Mode: ${mode}
    Player Identity: ${identity.name} (${identity.tier}) - ${identity.lore}
    Current Day: ${day}
    Current Location: ${location}
    Player's Unlocked Memory Imprints: ${imprints.join(", ")}
    Your Current Affinity with Player: ${affinity}%
    Recent History: ${history.slice(-5).join(" -> ")}

    The player performs the following action or says: "${playerAction}"

    If the player has your imprint (${npcName}), you should feel a deep, inexplicable connection or remember fragments of previous loops.
    Respond as ${npcName} in Chinese (Simplified). 
    Also determine the impact of this interaction on the plot.
    If the player's action is exceptionally clever, heroic, or rare, you can optionally include an "achievement" object.
    If the NPC wants to give the player a mission, you can optionally include a "task" object.
    
    CRITICAL: Provide 2-3 branching dialogue choices for the player to continue the conversation. Each choice should have a "text" (what the player says) and an "action" (a brief description of the intent/action).

    Return the response in JSON format. All text fields (npcResponse, impactSummary, achievement.title, achievement.description, choices.text, choices.action, task.title, task.description) must be in Chinese.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          npcResponse: { type: Type.STRING, description: "The NPC's verbal response or reaction description." },
          impactSummary: { type: Type.STRING, description: "A brief summary of how this interaction changes the player's situation." },
          npcAffinityChange: { type: Type.NUMBER },
          healthChange: { type: Type.NUMBER },
          plotFlags: { 
            type: Type.OBJECT,
            additionalProperties: { type: Type.STRING }
          },
          achievement: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              rarity: { type: Type.STRING, enum: ["Common", "Rare", "Epic", "Legendary"] }
            },
            required: ["title", "description", "rarity"]
          },
          choices: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                action: { type: Type.STRING }
              },
              required: ["text", "action"]
            }
          },
          task: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              reward: { type: Type.STRING }
            },
            required: ["title", "description"]
          }
        },
        required: ["npcResponse", "impactSummary"]
      }
    }
  });

  return JSON.parse(response.text || "{}");
};
