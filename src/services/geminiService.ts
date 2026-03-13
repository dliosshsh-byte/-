import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { Identity } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface GameEvent {
  description: string;
  choices: {
    text: string;
    impact: string;
    alignment: 'Good' | 'Evil' | 'Chaotic';
  }[];
  npcAffinityChanges?: { [npc: string]: number };
  npcsPresent?: string[];
  reputationChange?: number;
  healthChange?: number;
  newLocation?: string;
  achievement?: { title: string; description: string; rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' };
  task?: { title: string; description: string; reward?: string };
}

const safeParseJson = (text: string, fallback: any) => {
  if (!text) return fallback;
  const cleaned = text.replace(/```json\n?|```/g, "").trim();
  
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    console.error("JSON Parse Error:", e);
    console.error("Raw text attempted to parse:", cleaned);
    
    // Attempt basic repair for truncated JSON
    try {
      let repaired = cleaned;

      // 1. If it's an array, try to find the last complete object
      if (repaired.startsWith('[')) {
        const lastCompleteObjectEnd = repaired.lastIndexOf('}');
        if (lastCompleteObjectEnd !== -1) {
          const truncatedArray = repaired.substring(0, lastCompleteObjectEnd + 1) + ']';
          try {
            return JSON.parse(truncatedArray);
          } catch (innerE) {
            // continue to general repair
          }
        }
      }

      // 2. General repair: remove trailing incomplete parts
      // Remove trailing comma
      repaired = repaired.replace(/,\s*$/, "");
      // Remove trailing incomplete key or value after a comma (e.g., ',"lore')
      repaired = repaired.replace(/,\s*"[^"]*$/, "");
      
      // If it ends with a quote that isn't closed
      if ((repaired.match(/"/g) || []).length % 2 !== 0) {
        repaired += '"';
      }

      // Close open braces/brackets
      const openBraces = (repaired.match(/\{/g) || []).length;
      const closeBraces = (repaired.match(/\}/g) || []).length;
      const openBrackets = (repaired.match(/\[/g) || []).length;
      const closeBrackets = (repaired.match(/\]/g) || []).length;
      
      for (let i = 0; i < openBraces - closeBraces; i++) repaired += "}";
      for (let i = 0; i < openBrackets - closeBrackets; i++) repaired += "]";
      
      return JSON.parse(repaired);
    } catch (re) {
      console.error("JSON Repair failed:", re);
      return fallback;
    }
  }
};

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
    Player Identity: ${identity.identity_title} (Real Name: ${identity.name}, Tier: ${identity.tier}) - ${identity.lore}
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
    You MUST provide dynamic changes to the player's reputation (reputationChange) and NPC affinity (npcAffinityChanges) based on the event's outcome or choices.
    CRITICAL: You MUST list all important canon DC NPCs that appear or are mentioned in this event in the "npcsPresent" array. ALL NPC names MUST be in their standard Chinese translations (e.g., "蝙蝠侠" not "Batman", "小丑" not "Joker").

    Return the response in STRICT JSON format. Do not include any markdown formatting. All text fields and NPC names must be in Chinese (Simplified).
  `;

  let text = "";
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
            npcsPresent: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            reputationChange: { type: Type.NUMBER },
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
          required: ["description", "choices", "npcsPresent"]
        }
      }
    });
    text = response.text || "";
  } catch (apiErr) {
    console.error("Gemini API Error (Event):", apiErr);
    return { description: "多元宇宙的波动暂时阻断了信息的传递。", choices: [] };
  }

  const parsed = safeParseJson(text, { description: "发生了一些不可预见的异常，多元宇宙的波动干扰了现实。", choices: [], npcsPresent: [] });
  return {
    ...parsed,
    choices: Array.isArray(parsed.choices) ? parsed.choices : [],
    npcsPresent: Array.isArray(parsed.npcsPresent) ? parsed.npcsPresent : []
  };
};

export const generateIdentities = async (tier: string): Promise<Identity[]> => {
  const prompt = `
    Generate 3 unique DC Universe identity cards for a Roguelike game.
    Tier: ${tier}
    
    CRITICAL RULES:
    1. DO NOT use original canon NPCs as the identity (e.g., No "Batman", "Superman", "Joker").
    2. The identities MUST be ORIGINAL CHARACTERS (OCs) who have deep, secret, or unexpected connections to canon DC characters.
    3. Possible identities include: secret siblings, children, adopted children, blood relatives, lovers, disciples, or clones (created via dark experiments or accidents) of famous DC characters.
    4. The identity_title should reflect this relationship or their unique role (e.g., "The Forgotten Son of Wayne", "Clone of Krypton", "Disciple of the Bat").

    For each identity, return JSON with: 
    - name (真实姓名)
    - identity_title (身份称号)
    - age (18-60)
    - appearance (外貌): { hair: string (头发样式), eyes: string (眼睛样式), score: number (外貌评分 1-100), description: string (外貌描述) }
    - relatives (亲属): array of strings (e.g. ["布鲁斯·韦恩 (父亲)", "未知 (母亲)"])
    - bio (1-2 sentences explaining their origin and connection to canon)
    - lore (flavorful quote)
    - surface_identity (社会身份, their cover in the world)
    - hidden_identity (隐藏身份, their secret role or origin)
    - favor (initial affinity with key NPCs, e.g. {"蝙蝠侠": 10})
    - skill (core skill)
    - bloodline (Epic/Legendary only)
    - hidden_power (Epic/Legendary only)

    All text must be in Chinese (Simplified). ALL NPC names MUST be in their standard Chinese translations (e.g., "蝙蝠侠" not "Batman", "小丑" not "Joker"). Return ONLY a JSON array. No markdown.
  `;

  let text = "";
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              identity_title: { type: Type.STRING },
              age: { type: Type.NUMBER },
              appearance: {
                type: Type.OBJECT,
                properties: {
                  hair: { type: Type.STRING },
                  eyes: { type: Type.STRING },
                  score: { type: Type.NUMBER },
                  description: { type: Type.STRING }
                },
                required: ["hair", "eyes", "score", "description"]
              },
              relatives: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              bio: { type: Type.STRING },
              lore: { type: Type.STRING },
              surface_identity: { type: Type.STRING },
              hidden_identity: { type: Type.STRING },
              favor: { 
                type: Type.OBJECT,
                additionalProperties: { type: Type.NUMBER }
              },
              skill: { type: Type.STRING },
              bloodline: { type: Type.STRING },
              hidden_power: { type: Type.STRING }
            },
            required: ["name", "identity_title", "age", "appearance", "relatives", "bio", "lore", "surface_identity", "favor", "skill"]
          }
        }
      }
    });
    text = response.text || "";
  } catch (apiErr) {
    console.error("Gemini API Error (Identities):", apiErr);
    return [];
  }

  const identities = safeParseJson(text, []);
  return (Array.isArray(identities) ? identities : []).map((id: any) => ({
    ...id,
    tier,
    id: Math.random().toString(36).substr(2, 9)
  }));
};

export const generateAvatar = async (identity: Identity): Promise<string | null> => {
  const prompt = `Anime style, upper body portrait, character card setting. 
  Character description: ${identity.appearance?.description || identity.bio}. 
  Hair: ${identity.appearance?.hair || 'unknown'}. 
  Eyes: ${identity.appearance?.eyes || 'unknown'}. 
  Age: ${identity.age}. 
  Role: ${identity.identity_title}. 
  High quality, detailed, masterpiece.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: prompt,
    });
    
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
      }
    }
  } catch (err) {
    console.error("Failed to generate avatar:", err);
  }
  return null;
};

export interface InteractionResult {
  npcResponse: string;
  impactSummary: string;
  npcAffinityChange?: number;
  reputationChange?: number;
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
    Player Identity: ${identity.identity_title} (Real Name: ${identity.name}, Tier: ${identity.tier}) - ${identity.lore}
    Current Day: ${day}
    Current Location: ${location}
    Player's Unlocked Memory Imprints: ${imprints.join(", ")}
    Your Current Affinity with Player: ${affinity}%
    Recent History: ${history.slice(-5).join(" -> ")}

    The player performs the following action or says: "${playerAction}"

    If the player has your imprint (${npcName}), you should feel a deep, inexplicable connection or remember fragments of previous loops.
    Respond as ${npcName} in Chinese (Simplified). 
    Also determine the impact of this interaction on the plot, including dynamic changes to the player's reputation (reputationChange) and your affinity with the player (npcAffinityChange).
    If the player's action is exceptionally clever, heroic, or rare, you can optionally include an "achievement" object.
    If the NPC wants to give the player a mission, you can optionally include a "task" object.
    
    CRITICAL: Provide 2-3 branching dialogue choices for the player to continue the conversation. Each choice should have a "text" (what the player says) and an "action" (a brief description of the intent/action).

    Return the response in JSON format. All text fields (npcResponse, impactSummary, achievement.title, achievement.description, choices.text, choices.action, task.title, task.description) and NPC names must be in Chinese (Simplified).
  `;

  let text = "";
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            npcResponse: { type: Type.STRING, description: "The NPC's verbal response or reaction description." },
            impactSummary: { type: Type.STRING, description: "A brief summary of how this interaction changes the player's situation." },
            npcAffinityChange: { type: Type.NUMBER },
            reputationChange: { type: Type.NUMBER },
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
    text = response.text || "";
  } catch (apiErr) {
    console.error("Gemini API Error (Interaction):", apiErr);
    return { npcResponse: "由于多元宇宙的干扰，对方暂时无法回应。", impactSummary: "互动中断。" };
  }

  const parsed = safeParseJson(text, { npcResponse: "由于多元宇宙的干扰，对方暂时无法回应。", impactSummary: "互动中断。" });
  return {
    ...parsed,
    choices: Array.isArray(parsed.choices) ? parsed.choices : (parsed.choices ? [] : undefined)
  };
};
