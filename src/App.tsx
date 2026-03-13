import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Skull, 
  Zap, 
  Heart, 
  MapPin, 
  Users, 
  History, 
  Sparkles, 
  Shield, 
  Sword,
  RefreshCw,
  ChevronRight,
  BookOpen,
  AlertTriangle,
  MessageSquare,
  Send,
  X,
  Trophy,
  Award,
  Star,
  ListTodo,
  ShieldCheck,
  Fingerprint,
  User,
  Calendar,
  Briefcase,
  EyeOff,
} from 'lucide-react';
import { generateEvent, generateIdentities, interactWithNPC, GameEvent, InteractionResult, generateAvatar } from './services/geminiService';
import { Identity, LoopState, Imprint, GameState, Achievement, Task } from './types';

const USER_EMAIL = "dliosshsh@gmail.com"; // From context

type Phase = 'MODE_SELECT' | 'IDENTITY_CATEGORY_SELECT' | 'IDENTITY_DRAW' | 'PLAYING' | 'REINCARNATION' | 'LOADING';

export default function App() {
  const [phase, setPhase] = useState<Phase>('LOADING');
  const [mode, setMode] = useState<'Normal' | 'Nightmare'>('Normal');
  const [loop, setLoop] = useState<LoopState | null>(null);
  const [imprints, setImprints] = useState<Imprint[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sealedArchives, setSealedArchives] = useState<any[]>([]);
  const [currentIdentity, setCurrentIdentity] = useState<Identity | null>(null);
  const [identityOptions, setIdentityOptions] = useState<Identity[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameState>({ affinity: {}, history: [], reputation: 0, eventHistory: [] });
  const [currentEvent, setCurrentEvent] = useState<GameEvent | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // UI States
  const [newAchievement, setNewAchievement] = useState<Achievement | null>(null);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showTasks, setShowTasks] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showArchives, setShowArchives] = useState(false);
  const [selectedArchiveId, setSelectedArchiveId] = useState<number | null>(null);
  const [eventInput, setEventInput] = useState("");

  // Interaction State
  const [isInteracting, setIsInteracting] = useState(false);
  const [selectedNPC, setSelectedNPC] = useState<string | null>(null);
  const [interactionInput, setInteractionInput] = useState("");
  const [interactionResult, setInteractionResult] = useState<InteractionResult | null>(null);

  // Initial Load
  const [isAvatarZoomed, setIsAvatarZoomed] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: USER_EMAIL })
        });
        const res = await fetch(`/api/state/${USER_EMAIL}`);
        const data = await res.json();
        setImprints(data.imprints || []);
        setAchievements(data.achievements || []);
        setTasks(data.tasks || []);
        setSealedArchives(data.sealedArchives || []);
        if (data.loop) {
          setLoop(data.loop);
          const state = JSON.parse(data.loop.state_json);
          setGameState({ 
            affinity: state.affinity || {}, 
            history: state.history || [], 
            reputation: data.loop.reputation || 0,
            eventHistory: data.eventHistory || []
          });
          setPhase('PLAYING');
          // Trigger first event if none exists
          fetchNextEvent(data.loop, { 
            affinity: state.affinity || {}, 
            history: state.history || [], 
            reputation: data.loop.reputation || 0,
            eventHistory: data.eventHistory || []
          }, data.imprints);
        } else {
          setPhase('MODE_SELECT');
        }
      } catch (err) {
        console.error("Init failed", err);
      }
    };
    init();
  }, []);

  const fetchNextEvent = async (currentLoop: LoopState, state: GameState, currentImprints: Imprint[]) => {
    setIsProcessing(true);
    try {
      const event = await generateEvent(
        currentLoop.mode,
        { name: currentLoop.identity_name, tier: currentLoop.identity_tier, lore: "" },
        currentLoop.day,
        currentLoop.location,
        state.history,
        currentImprints.map(i => i.npc_name)
      );
      
      if (event.npcsPresent && event.npcsPresent.length > 0) {
        setGameState(prev => {
          const newAffinity = { ...prev.affinity };
          let changed = false;
          event.npcsPresent!.forEach(npc => {
            if (newAffinity[npc] === undefined) {
              newAffinity[npc] = 0;
              changed = true;
            }
          });
          return changed ? { ...prev, affinity: newAffinity } : prev;
        });
      }

      setCurrentEvent(event);
      if (event.achievement) {
        unlockAchievement(event.achievement);
      }
      if (event.task) {
        addTask(event.task);
      }
    } catch (err) {
      console.error("Event generation failed", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const unlockAchievement = async (achievement: Achievement) => {
    if (achievements.some(a => a.title === achievement.title)) return;
    
    setNewAchievement(achievement);
    setAchievements(prev => [...prev, achievement]);
    
    await fetch('/api/unlock-achievement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: USER_EMAIL, ...achievement })
    });

    setTimeout(() => setNewAchievement(null), 5000);
  };

  const addTask = async (task: { title: string; description: string; reward?: string }) => {
    if (tasks.some(t => t.title === task.title)) return;
    
    const newTask: Task = { ...task, status: 'ACTIVE' };
    setTasks(prev => [...prev, newTask]);
    
    await fetch('/api/add-task', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: USER_EMAIL, ...task })
    });
  };

  const handleStartLoop = async (selectedMode: 'Normal' | 'Nightmare') => {
    setMode(selectedMode);
    setPhase('IDENTITY_CATEGORY_SELECT');
  };

  const handleSelectCategory = async (category: string) => {
    setSelectedCategory(category);
    setPhase('IDENTITY_DRAW');
    setIsProcessing(true);
    try {
      const identities = await generateIdentities(category);
      setIdentityOptions(identities);
    } catch (err) {
      console.error("Fetch identities failed", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmIdentity = async (identity: Identity) => {
    setIsProcessing(true);
    try {
      // Generate Avatar
      const avatarUrl = await generateAvatar(identity);
      const identityWithAvatar = { ...identity, avatar_url: avatarUrl || undefined };
      
      setCurrentIdentity(identityWithAvatar);
      
      await fetch('/api/start-loop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: USER_EMAIL, mode, identity: identityWithAvatar, archiveId: selectedArchiveId })
      });

      let initialReputation = 0;
      let initialAffinity = identityWithAvatar.favor;
      let initialHistory = ["Arrived in Gotham City"];

      if (selectedArchiveId) {
        const archive = sealedArchives.find(a => a.id === selectedArchiveId);
        if (archive) {
          const parsedState = JSON.parse(archive.state_json);
          initialReputation = parsedState.reputation || 0;
          // We can inherit some affinity or history if needed, but for now just reputation
        }
      }

      const newLoop: LoopState = {
        user_email: USER_EMAIL,
        mode,
        identity_id: identityWithAvatar.id,
        identity_name: identityWithAvatar.identity_title,
        identity_tier: identityWithAvatar.tier,
        health: 100,
        max_health: 100,
        day: 1,
        location: "Gotham City",
        reputation: initialReputation,
        state_json: JSON.stringify({ 
          affinity: initialAffinity, 
          history: initialHistory,
          reputation: initialReputation,
          identity: identityWithAvatar 
        })
      };
      setLoop(newLoop);
      setTasks([]); // Reset tasks for the new loop
      setGameState({ affinity: initialAffinity, history: initialHistory, reputation: initialReputation, eventHistory: [] });
      setPhase('PLAYING');
      fetchNextEvent(newLoop, { affinity: initialAffinity, history: initialHistory, reputation: initialReputation, eventHistory: [] }, imprints);
    } catch (err) {
      console.error("Confirm identity failed", err);
    } finally {
      setIsProcessing(false);
      setSelectedArchiveId(null);
    }
  };

  const handleChoice = async (choice: { text: string, impact: string }) => {
    if (!loop || !currentEvent) return;
    setIsProcessing(true);

    const newHistory = [...gameState.history, `${currentEvent.description} -> ${choice.text}`];
    const newAffinity = { ...gameState.affinity };
    if (currentEvent.npcAffinityChanges) {
      Object.entries(currentEvent.npcAffinityChanges).forEach(([npc, change]) => {
        newAffinity[npc] = (newAffinity[npc] || 0) + change;
        if (newAffinity[npc] >= 100) {
          // Unlock imprint
          fetch('/api/unlock-imprint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: USER_EMAIL, npc_name: npc })
          });
          if (!imprints.find(i => i.npc_name === npc)) {
            setImprints(prev => [...prev, { npc_name: npc, affinity_level: 100, unlocked: true }]);
          }
        }
      });
    }

    const newHealth = Math.max(0, loop.health + (currentEvent.healthChange || 0));
    const newReputation = gameState.reputation + (currentEvent.reputationChange || 0);
    const newDay = loop.day + 1;
    const newLocation = currentEvent.newLocation || loop.location;
    const newStateJson = JSON.stringify({ affinity: newAffinity, history: newHistory, reputation: newReputation });

    const updatedLoop = { ...loop, health: newHealth, day: newDay, location: newLocation, reputation: newReputation, state_json: newStateJson };
    setLoop(updatedLoop);
    setGameState({ affinity: newAffinity, history: newHistory, reputation: newReputation, eventHistory: gameState.eventHistory });

    await fetch('/api/update-loop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: USER_EMAIL, health: newHealth, day: newDay, location: newLocation, reputation: newReputation, state_json: newStateJson })
    });

    if (newHealth <= 0) {
      setPhase('REINCARNATION');
      await fetch('/api/end-loop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: USER_EMAIL, outcome: 'DEATH', summary: `Died on Day ${newDay} as ${loop.identity_name}` })
      });
    } else {
      fetchNextEvent(updatedLoop, { affinity: newAffinity, history: newHistory, reputation: newReputation, eventHistory: gameState.eventHistory }, imprints);
    }
  };

  const handleInteraction = async (customAction?: string) => {
    if (!loop || !selectedNPC) return;
    const action = customAction || interactionInput;
    if (!action.trim()) return;

    setIsProcessing(true);
    try {
      const result = await interactWithNPC(
        selectedNPC,
        action,
        loop.mode,
        { name: loop.identity_name, tier: loop.identity_tier, lore: "" },
        loop.day,
        loop.location,
        gameState.history,
        imprints.map(i => i.npc_name),
        gameState.affinity[selectedNPC] || 0
      );
      setInteractionResult(result);
      
      if (result.achievement) {
        unlockAchievement(result.achievement);
      }
      if (result.task) {
        addTask(result.task);
      }

      // Apply impacts
      const newHistory = [...gameState.history, `与 ${selectedNPC} 互动: ${action} -> ${result.impactSummary}`];
      const newAffinity = { ...gameState.affinity };
      if (result.npcAffinityChange) {
        newAffinity[selectedNPC] = (newAffinity[selectedNPC] || 0) + result.npcAffinityChange;
        if (newAffinity[selectedNPC] >= 100) {
          fetch('/api/unlock-imprint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: USER_EMAIL, npc_name: selectedNPC })
          });
          if (!imprints.find(i => i.npc_name === selectedNPC)) {
            setImprints(prev => [...prev, { npc_name: selectedNPC, affinity_level: 100, unlocked: true }]);
          }
        }
      }

      const newHealth = Math.max(0, loop.health + (result.healthChange || 0));
      const newReputation = gameState.reputation + (result.reputationChange || 0);
      const newStateJson = JSON.stringify({ affinity: newAffinity, history: newHistory, reputation: newReputation });

      const updatedLoop = { ...loop, health: newHealth, reputation: newReputation, state_json: newStateJson };
      setLoop(updatedLoop);
      setGameState({ affinity: newAffinity, history: newHistory, reputation: newReputation, eventHistory: gameState.eventHistory });

      await fetch('/api/update-loop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: USER_EMAIL, health: newHealth, day: loop.day, location: loop.location, reputation: newReputation, state_json: newStateJson })
      });

      if (newHealth <= 0) {
        setPhase('REINCARNATION');
        await fetch('/api/end-loop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: USER_EMAIL, outcome: 'DEATH', summary: `在与 ${selectedNPC} 互动后死亡` })
        });
      }
    } catch (err) {
      console.error("Interaction failed", err);
    } finally {
      setIsProcessing(false);
      setInteractionInput("");
    }
  };

  const handleCustomEventAction = async () => {
    if (!loop || !currentEvent || !eventInput.trim()) return;
    setIsProcessing(true);
    try {
      // We'll treat custom event action as an interaction with the "World" or the current situation
      const result = await interactWithNPC(
        "环境",
        `在当前情况下行动: ${eventInput}`,
        loop.mode,
        { name: loop.identity_name, tier: loop.identity_tier, lore: "" },
        loop.day,
        loop.location,
        gameState.history,
        imprints.map(i => i.npc_name),
        0
      );

      setEventInput("");
      
      if (result.achievement) {
        unlockAchievement(result.achievement);
      }
      if (result.task) {
        addTask(result.task);
      }

      const newHistory = [...gameState.history, `${currentEvent.description} -> 自定义行动: ${eventInput} -> ${result.impactSummary}`];
      const newAffinity = { ...gameState.affinity };
      const newHealth = Math.max(0, loop.health + (result.healthChange || 0));
      const newReputation = gameState.reputation + (result.reputationChange || 0);
      const newDay = loop.day + 1;
      const newStateJson = JSON.stringify({ affinity: newAffinity, history: newHistory, reputation: newReputation });

      const updatedLoop = { ...loop, health: newHealth, day: newDay, reputation: newReputation, state_json: newStateJson };
      setLoop(updatedLoop);
      setGameState({ affinity: newAffinity, history: newHistory, reputation: newReputation, eventHistory: gameState.eventHistory });

      await fetch('/api/update-loop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: USER_EMAIL, health: newHealth, day: newDay, location: loop.location, reputation: newReputation, state_json: newStateJson })
      });

      if (newHealth <= 0) {
        setPhase('REINCARNATION');
      } else {
        fetchNextEvent(updatedLoop, { affinity: newAffinity, history: newHistory, reputation: newReputation, eventHistory: gameState.eventHistory }, imprints);
      }
    } catch (err) {
      console.error("Custom action failed", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const resetGame = () => {
    setPhase('MODE_SELECT');
    setLoop(null);
    setCurrentIdentity(null);
    setCurrentEvent(null);
    setTasks([]);
  };

  if (phase === 'LOADING') {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-400 font-mono">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="animate-spin w-8 h-8 text-emerald-500" />
          <p className="tracking-widest uppercase text-xs">正在初始化多元宇宙...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* Background Grid */}
      <div className="fixed inset-0 bg-[linear-gradient(to_right,#18181b_1px,transparent_1px),linear-gradient(to_bottom,#18181b_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] pointer-events-none" />

      <main className="relative z-10 max-w-4xl mx-auto px-6 py-12">
        <AnimatePresence mode="wait">
          {phase === 'MODE_SELECT' && (
            <motion.div 
              key="mode-select"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 text-center"
            >
              <div className="space-y-4">
                <h1 className="text-6xl font-black tracking-tighter uppercase italic">
                  DC: <span className="text-emerald-500">轮回</span>
                </h1>
                <p className="text-zinc-500 max-w-lg mx-auto font-mono text-sm leading-relaxed">
                  多元宇宙正在崩溃。你的灵魂陷入了循环。
                  每一次死亡都是一次教训。每一段记忆都是一件武器。
                </p>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <button 
                  onClick={() => handleStartLoop('Normal')}
                  className="group relative p-8 bg-zinc-900 border border-zinc-800 rounded-2xl text-left hover:border-emerald-500/50 transition-all"
                >
                  <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-100 transition-opacity">
                    <Shield className="w-12 h-12 text-emerald-500" />
                  </div>
                  <h3 className="text-xl font-bold mb-2">主宇宙</h3>
                  <p className="text-zinc-500 text-sm mb-6">标准现实。跟随正义联盟，穿梭于哥谭，建立你的传奇。</p>
                  <div className="flex items-center text-emerald-500 text-xs font-mono font-bold uppercase tracking-widest">
                    进入普通模式 <ChevronRight className="w-4 h-4 ml-1" />
                  </div>
                </button>

                <button 
                  onClick={() => handleStartLoop('Nightmare')}
                  className="group relative p-8 bg-zinc-900 border border-zinc-800 rounded-2xl text-left hover:border-red-500/50 transition-all"
                >
                  <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-100 transition-opacity">
                    <AlertTriangle className="w-12 h-12 text-red-500" />
                  </div>
                  <h3 className="text-xl font-bold mb-2">黑暗多元宇宙</h3>
                  <p className="text-zinc-500 text-sm mb-6">扭曲的噩梦。高风险，高回报。只有最强大的身份才能在此生存。</p>
                  <div className="flex items-center text-red-500 text-xs font-mono font-bold uppercase tracking-widest">
                    进入噩梦模式 <ChevronRight className="w-4 h-4 ml-1" />
                  </div>
                </button>
              </div>

              {imprints.length > 0 && (
                <div className="pt-12 border-t border-zinc-900">
                  <h4 className="text-xs font-mono text-zinc-600 uppercase tracking-[0.2em] mb-6">已解锁的记忆印记</h4>
                  <div className="flex flex-wrap justify-center gap-3">
                    {imprints.map(i => (
                      <span key={i.npc_name} className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-500 text-[10px] font-bold uppercase tracking-wider">
                        {i.npc_name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-8 flex flex-col items-center gap-4">
                {selectedArchiveId && (
                  <div className="flex items-center gap-3 px-4 py-2 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                    <BookOpen className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-mono text-amber-500 uppercase tracking-widest">
                      已选择继承档案: {sealedArchives.find(a => a.id === selectedArchiveId)?.identity_name}
                    </span>
                    <button 
                      onClick={() => setSelectedArchiveId(null)}
                      className="p-1 hover:bg-amber-500/20 rounded-full transition-colors"
                    >
                      <X className="w-3 h-3 text-amber-500" />
                    </button>
                  </div>
                )}
                <button
                  onClick={() => setShowArchives(true)}
                  className="flex items-center gap-2 px-6 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-400 hover:text-white hover:border-zinc-600 transition-all font-mono text-sm uppercase tracking-widest"
                >
                  <BookOpen className="w-4 h-4" />
                  封存档案
                </button>
              </div>
            </motion.div>
          )}

          {phase === 'IDENTITY_CATEGORY_SELECT' && (
            <motion.div 
              key="category-select"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 text-center"
            >
              <div className="space-y-4">
                <h2 className="text-4xl font-black tracking-tighter uppercase italic">选择身份范畴</h2>
                <p className="text-zinc-500 max-w-lg mx-auto font-mono text-sm leading-relaxed">
                  你的灵魂在虚空中回响。选择一个范畴，决定你在这个轮回中的起点。
                </p>
              </div>

              <div className="grid md:grid-cols-4 gap-6">
                {[
                  { id: 'Common', name: '凡人', desc: '平民、职员或基层人员。虽然弱小，但往往能避开大事件的中心。', icon: User, hoverBorder: 'hover:border-zinc-500/50', iconColor: 'text-zinc-500', textColor: 'text-zinc-500' },
                  { id: 'Uncommon', name: '超凡', desc: '专家、初级异能者。拥有一定的自保能力和特殊技能。', icon: Zap, hoverBorder: 'hover:border-blue-500/50', iconColor: 'text-blue-500', textColor: 'text-blue-500' },
                  { id: 'Epic', name: '史诗', desc: '拥有强大血脉或特殊身世的角色。他们的存在本身就是谜团。', icon: Shield, hoverBorder: 'hover:border-orange-500/50', iconColor: 'text-orange-500', textColor: 'text-orange-500' },
                  { id: 'Legendary', name: '传奇', desc: '被腐蚀的英雄或宇宙实体。拥有改变世界的力量，但也伴随着巨大的风险。', icon: Sparkles, hoverBorder: 'hover:border-purple-500/50', iconColor: 'text-purple-500', textColor: 'text-purple-500' }
                ].map((cat) => (
                  <button 
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`group relative p-8 bg-zinc-900 border border-zinc-800 rounded-2xl text-left ${cat.hoverBorder} transition-all`}
                  >
                    <div className={`absolute top-4 right-4 opacity-10 group-hover:opacity-100 transition-opacity ${cat.iconColor}`}>
                      <cat.icon className="w-12 h-12" />
                    </div>
                    <h3 className="text-xl font-bold mb-2">{cat.name}</h3>
                    <p className="text-zinc-500 text-sm mb-6">{cat.desc}</p>
                    <div className={`flex items-center ${cat.textColor} text-xs font-mono font-bold uppercase tracking-widest`}>
                      选择此范畴 <ChevronRight className="w-4 h-4 ml-1" />
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {phase === 'IDENTITY_DRAW' && (
            <motion.div 
              key="identity-draw"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="flex flex-col items-center justify-center min-h-[60vh] space-y-8"
            >
              {isProcessing ? (
                <div className="text-center space-y-6">
                  <div className="w-24 h-36 bg-zinc-900 border-2 border-dashed border-zinc-800 rounded-xl mx-auto flex items-center justify-center">
                    <RefreshCw className="w-8 h-8 text-emerald-500 animate-spin" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-bold">正在编织命运...</h2>
                    <p className="text-zinc-500 text-sm font-mono">正在从多元宇宙中提取身份片段。</p>
                  </div>
                </div>
              ) : (
                <div className="w-full space-y-8">
                  <div className="text-center space-y-2">
                    <h2 className="text-3xl font-black italic uppercase">选择你的宿主</h2>
                    <p className="text-zinc-500 text-sm font-mono">从以下三个可能的身份中选择一个。一旦显现，无法更改。</p>
                  </div>
                  
                  <div className="grid md:grid-cols-3 gap-6">
                    {identityOptions?.map((id) => (
                      <motion.div 
                        key={id.id}
                        whileHover={{ y: -10 }}
                        className="group relative bg-zinc-900 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col"
                      >
                        <div className={`h-1.5 ${
                          id.tier === 'Legendary' ? 'bg-purple-500' :
                          id.tier === 'Epic' ? 'bg-orange-500' :
                          id.tier === 'Rare' ? 'bg-blue-500' : 'bg-zinc-500'
                        }`} />
                        <div className="p-6 flex-1 flex flex-col space-y-4">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-widest">{id.tier === 'Legendary' ? '传说' : id.tier === 'Epic' ? '史诗' : id.tier === 'Rare' ? '稀有' : id.tier === 'Uncommon' ? '超凡' : '普通'}</span>
                              <h3 className="text-xl font-black italic uppercase leading-tight">{id.identity_title}</h3>
                              <p className="text-[10px] text-zinc-500 font-mono mt-1">真实姓名: {id.name}</p>
                            </div>
                            <div className="p-2 bg-zinc-800 rounded-lg">
                              <Fingerprint className="w-4 h-4 text-emerald-500" />
                            </div>
                          </div>
                          
                          <div className="space-y-2">
                            <p className="text-zinc-400 text-xs leading-relaxed line-clamp-3 italic">"{id.lore}"</p>
                            <p className="text-zinc-500 text-[10px] leading-relaxed">{id.bio}</p>
                          </div>

                          <div className="space-y-2 pt-4 border-t border-zinc-800">
                            <div className="flex items-center gap-2">
                              <User className="w-3 h-3 text-zinc-500" />
                              <span className="text-[10px] text-zinc-400">年龄: {id.age}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Briefcase className="w-3 h-3 text-zinc-500" />
                              <span className="text-[10px] text-zinc-400">社会身份: {id.surface_identity}</span>
                            </div>
                            {id.hidden_identity && id.hidden_identity !== "None" && (
                              <div className="flex items-center gap-2">
                                <EyeOff className="w-3 h-3 text-red-500/50" />
                                <span className="text-[10px] text-red-400/70">隐藏身份: ???</span>
                              </div>
                            )}
                          </div>

                          <button 
                            onClick={() => handleConfirmIdentity(id)}
                            className="w-full py-3 mt-auto bg-zinc-800 text-white font-bold rounded-xl group-hover:bg-emerald-600 transition-colors text-xs uppercase tracking-widest"
                          >
                            选择此身份
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {phase === 'PLAYING' && loop && (
            <motion.div 
              key="playing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="grid md:grid-cols-3 gap-8"
            >
              {/* Sidebar: Status */}
              <div className="space-y-6">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
                  <div className="relative h-32 bg-zinc-800">
                    <img 
                      src={`https://picsum.photos/seed/${loop.identity_name}/800/400?grayscale&blur=2`} 
                      className="w-full h-full object-cover opacity-50"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-900 to-transparent" />
                    <div className="absolute -bottom-6 left-6">
                      <div 
                        className="w-16 h-16 bg-zinc-900 border-2 border-zinc-800 rounded-xl overflow-hidden shadow-xl cursor-pointer hover:border-emerald-500/50 transition-colors"
                        onClick={() => setIsAvatarZoomed(true)}
                      >
                        <img 
                          src={JSON.parse(loop.state_json).identity?.avatar_url || `https://picsum.photos/seed/${loop.identity_name}/200/200?grayscale`} 
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    </div>
                  </div>
                  
                  <div className="p-6 pt-10 space-y-6">
                    <div>
                      <h3 className="font-black text-xl uppercase italic tracking-tighter">{loop.identity_name}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                          loop.identity_tier === 'Legendary' ? 'border-purple-500/50 text-purple-400 bg-purple-500/10' :
                          loop.identity_tier === 'Epic' ? 'border-orange-500/50 text-orange-400 bg-orange-500/10' :
                          loop.identity_tier === 'Rare' ? 'border-blue-500/50 text-blue-400 bg-blue-500/10' :
                          'border-zinc-700 text-zinc-500 bg-zinc-800'
                        } uppercase tracking-widest`}>
                          {loop.identity_tier === 'Legendary' ? '传说' : loop.identity_tier === 'Epic' ? '史诗' : loop.identity_tier === 'Rare' ? '稀有' : loop.identity_tier === 'Uncommon' ? '超凡' : '普通'}
                        </span>
                      </div>
                    </div>

                    {loop.state_json && (() => {
                      const state = JSON.parse(loop.state_json);
                      const identity = state.identity as Identity;
                      if (!identity) return null;
                      return (
                        <div className="space-y-4 pt-4 border-t border-zinc-800/50">
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <p className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">真实姓名</p>
                              <p className="text-xs font-bold text-zinc-400">{identity.name}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">年龄</p>
                              <p className="text-xs font-bold text-zinc-400">{identity.age}</p>
                            </div>
                          </div>
                          
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <p className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">社会身份</p>
                              <p className="text-xs font-bold text-zinc-400 truncate" title={identity.surface_identity}>{identity.surface_identity}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">核心技能</p>
                              <p className="text-xs font-bold text-emerald-400">{identity.skill}</p>
                            </div>
                          </div>

                          {identity.hidden_identity && identity.hidden_identity !== "None" && (
                            <div className="space-y-1 p-2 bg-red-500/5 border border-red-500/10 rounded-lg">
                              <p className="text-[8px] font-mono text-red-500/50 uppercase tracking-widest flex items-center gap-1">
                                <EyeOff className="w-2 h-2" /> 隐藏身份 (秘密)
                              </p>
                              <p className="text-xs font-bold text-red-400/70">{identity.hidden_identity}</p>
                            </div>
                          )}
                          
                          <div className="grid grid-cols-1 gap-3">
                            {identity.bloodline && (
                              <div className="space-y-1">
                                <p className="text-[8px] font-mono text-amber-500/50 uppercase tracking-widest">血脉传承</p>
                                <p className="text-xs font-bold text-amber-400/70">{identity.bloodline}</p>
                              </div>
                            )}
                            {identity.hidden_power && (
                              <div className="space-y-1">
                                <p className="text-[8px] font-mono text-purple-500/50 uppercase tracking-widest">潜在能力</p>
                                <p className="text-xs font-bold text-purple-400/70">{identity.hidden_power}</p>
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <p className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">个人档案</p>
                            <div className="relative">
                              <div className="absolute -left-2 top-0 bottom-0 w-0.5 bg-zinc-800" />
                              <p className="text-[10px] text-zinc-500 leading-relaxed italic bg-zinc-800/30 p-3 rounded-r-lg border-y border-r border-zinc-800/50">
                                {identity.bio}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="space-y-4">
                      <div className="space-y-2">
                        <div className="flex justify-between text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                          <span>生命值</span>
                          <span>{loop.health}%</span>
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${loop.health}%` }}
                            className={`h-full ${loop.health < 30 ? 'bg-red-500' : 'bg-emerald-500'}`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between py-2 border-y border-zinc-800/50">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3 h-3 text-zinc-500" />
                          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">{loop.location}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <History className="w-3 h-3 text-zinc-500" />
                          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">第 {loop.day} 天</span>
                        </div>
                      </div>
                      
                      <button
                        onClick={() => setShowProfile(true)}
                        className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors text-xs font-mono uppercase tracking-widest flex items-center justify-center gap-2"
                      >
                        <User className="w-4 h-4" />
                        查看个人档案
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">声望等级</h4>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-emerald-500/10 rounded-xl">
                      <Star className="w-6 h-6 text-emerald-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-black text-emerald-400">{gameState.reputation}</p>
                      <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">当前声望</p>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">任务列表</h4>
                    <button 
                      onClick={() => setShowTasks(true)}
                      className="p-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-500 hover:bg-emerald-500 hover:text-white transition-all"
                    >
                      <ListTodo className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {tasks.slice(0, 2).map((t, i) => (
                      <div key={i} className="flex items-center gap-3 p-2 bg-zinc-800/30 rounded-lg border border-zinc-800/50">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-[10px] font-bold text-zinc-400 truncate">{t.title}</span>
                      </div>
                    ))}
                    {tasks.length === 0 && (
                      <p className="text-[10px] font-mono text-zinc-700 italic">暂无活跃任务。</p>
                    )}
                  </div>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">成就与荣誉</h4>
                    <button 
                      onClick={() => setShowAchievements(true)}
                      className="p-1.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-500 hover:bg-amber-500 hover:text-white transition-all"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {achievements.slice(0, 4).map((a, i) => (
                      <div key={i} className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center" title={a.title}>
                        <Award className={`w-4 h-4 ${
                          a.rarity === 'Legendary' ? 'text-purple-500' :
                          a.rarity === 'Epic' ? 'text-orange-500' :
                          a.rarity === 'Rare' ? 'text-blue-500' : 'text-zinc-500'
                        }`} />
                      </div>
                    ))}
                    {achievements.length > 4 && (
                      <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-zinc-500">
                        +{achievements.length - 4}
                      </div>
                    )}
                    {achievements.length === 0 && (
                      <p className="text-[10px] font-mono text-zinc-700 italic">尚未获得成就。</p>
                    )}
                  </div>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">NPC 好感度</h4>
                    <button 
                      onClick={() => setIsInteracting(true)}
                      className="p-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-500 hover:bg-emerald-500 hover:text-white transition-all"
                      title="开启对话"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-4">
                    {Object.entries(gameState.affinity).length > 0 ? (
                      Object.entries(gameState.affinity).map(([npc, val]) => (
                        <div key={npc} className="group relative space-y-1">
                          <div className="flex justify-between text-[10px] font-bold uppercase tracking-tighter">
                            <span className="text-zinc-300">{npc}</span>
                            <span className={(val as number) >= 100 ? 'text-emerald-500' : 'text-zinc-500'}>{(val as number)}%</span>
                          </div>
                          <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500/50" style={{ width: `${Math.min(100, (val as number))}%` }} />
                          </div>
                          {imprints.some(i => i.npc_name === npc) && (
                            <div className="absolute -right-1 -top-1">
                              <Sparkles className="w-2 h-2 text-emerald-500" />
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <p className="text-[10px] font-mono text-zinc-700 italic">暂无显著联系。</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Main: Event Feed */}
              <div className="md:col-span-2 space-y-6">
                <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-8 min-h-[400px] flex flex-col relative">
                  {/* Interaction Modal */}
                  <AnimatePresence>
                    {isInteracting && (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-zinc-950/90 backdrop-blur-sm rounded-3xl p-8 flex flex-col"
                      >
                        <div className="flex justify-between items-center mb-6">
                          <div className="flex items-center gap-3">
                            <MessageSquare className="w-5 h-5 text-emerald-500" />
                            <h3 className="text-lg font-bold italic uppercase">NPC 对话系统</h3>
                          </div>
                          <button onClick={() => { setIsInteracting(false); setSelectedNPC(null); setInteractionResult(null); }} className="p-2 hover:bg-zinc-800 rounded-full transition-colors">
                            <X className="w-5 h-5 text-zinc-500" />
                          </button>
                        </div>

                        {!selectedNPC ? (
                          <div className="flex-1 space-y-4">
                            <p className="text-xs font-mono text-zinc-500 uppercase tracking-widest">选择要互动的对象 (已解锁印记或当前有交集者):</p>
                            <div className="grid grid-cols-2 gap-3">
                              {Array.from(new Set([...Object.keys(gameState.affinity), ...imprints.map(i => i.npc_name)])).map(npc => (
                                <button 
                                  key={npc}
                                  onClick={() => setSelectedNPC(npc)}
                                  className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl text-left hover:border-emerald-500/50 transition-all flex items-center justify-between group"
                                >
                                  <span className="font-bold text-sm">{npc}</span>
                                  {imprints.some(i => i.npc_name === npc) && <Sparkles className="w-3 h-3 text-emerald-500" />}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1 flex flex-col">
                            <div className="flex-1 overflow-y-auto space-y-6 mb-6 pr-2 custom-scrollbar">
                              <div className="flex items-start gap-3">
                                <div className="w-8 h-8 bg-zinc-800 rounded-lg flex items-center justify-center flex-shrink-0">
                                  <Users className="w-4 h-4 text-zinc-500" />
                                </div>
                                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-2xl rounded-tl-none max-w-[80%]">
                                  <p className="text-xs font-bold text-emerald-500 mb-1">{selectedNPC}</p>
                                  <p className="text-sm text-zinc-300 leading-relaxed">
                                    {interactionResult ? interactionResult.npcResponse : `你站在 ${selectedNPC} 面前。你想做什么或说什么？`}
                                  </p>
                                </div>
                              </div>

                              {interactionResult && (
                                <motion.div 
                                  initial={{ opacity: 0, y: 10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className="flex items-center gap-2 px-4 py-2 bg-emerald-500/5 border border-emerald-500/10 rounded-full w-fit mx-auto"
                                >
                                  <Sparkles className="w-3 h-3 text-emerald-500" />
                                  <span className="text-[10px] font-mono text-emerald-500/70 uppercase tracking-widest">影响: {interactionResult.impactSummary}</span>
                                </motion.div>
                              )}

                              {interactionResult?.choices && (
                                <div className="grid gap-2 mt-4">
                                  {interactionResult.choices?.map((choice, idx) => (
                                    <button
                                      key={idx}
                                      onClick={() => handleInteraction(choice.text)}
                                      disabled={isProcessing}
                                      className="w-full p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl text-left text-sm hover:border-emerald-500/50 hover:bg-zinc-800 transition-all group flex items-center justify-between"
                                    >
                                      <div className="flex items-center gap-3">
                                        <div className={`p-1.5 rounded-lg ${
                                          choice.alignment === 'Good' ? 'bg-emerald-500/10 text-emerald-500' :
                                          choice.alignment === 'Evil' ? 'bg-red-500/10 text-red-500' :
                                          'bg-amber-500/10 text-amber-500'
                                        }`}>
                                          {choice.alignment === 'Good' ? <ShieldCheck className="w-3.5 h-3.5" /> :
                                           choice.alignment === 'Evil' ? <Skull className="w-3.5 h-3.5" /> :
                                           <Zap className="w-3.5 h-3.5" />}
                                        </div>
                                        <div className="flex flex-col">
                                          <span className="font-bold text-zinc-200">{choice.text}</span>
                                          <span className="text-[10px] text-zinc-500 uppercase tracking-widest">{choice.action}</span>
                                        </div>
                                      </div>
                                      <ChevronRight className="w-4 h-4 text-zinc-700 group-hover:text-emerald-500 transition-colors" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="relative">
                              <input 
                                type="text"
                                value={interactionInput}
                                onChange={(e) => setInteractionInput(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleInteraction()}
                                placeholder={`输入你的行动或话语...`}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl py-4 pl-6 pr-16 text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
                              />
                              <button 
                                onClick={handleInteraction}
                                disabled={isProcessing || !interactionInput.trim()}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-emerald-500 text-white rounded-xl hover:bg-emerald-400 transition-all disabled:opacity-50"
                              >
                                {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                              </button>
                            </div>
                            <button 
                              onClick={() => { setSelectedNPC(null); setInteractionResult(null); }}
                              className="mt-4 text-[10px] font-mono text-zinc-600 uppercase tracking-widest hover:text-zinc-400 transition-colors"
                            >
                              ← 返回列表
                            </button>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {isProcessing && !isInteracting ? (
                    <div className="flex-1 flex flex-col items-center justify-center space-y-4 text-zinc-600">
                      <RefreshCw className="w-8 h-8 animate-spin" />
                      <p className="text-[10px] font-mono uppercase tracking-widest">正在计算时间线...</p>
                    </div>
                  ) : currentEvent ? (
                    <div className="flex-1 flex flex-col">
                      <div className="flex-1 space-y-6">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-emerald-500" />
                          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-[0.3em]">当前事件</span>
                        </div>
                        <p className="text-lg leading-relaxed text-zinc-200 font-serif italic">
                          {currentEvent.description}
                        </p>
                      </div>
                      
                      <div className="mt-12 space-y-4">
                        <div className="grid gap-3">
                          {currentEvent.choices?.map((choice, idx) => (
                            <button 
                              key={idx}
                              onClick={() => handleChoice(choice)}
                              className="group relative flex items-center justify-between p-4 bg-zinc-800/50 border border-zinc-700/50 rounded-xl hover:bg-zinc-800 hover:border-emerald-500/50 transition-all text-left overflow-hidden"
                            >
                              <div className="flex items-center gap-4">
                                <div className={`p-2 rounded-lg ${
                                  choice.alignment === 'Good' ? 'bg-emerald-500/10 text-emerald-500' :
                                  choice.alignment === 'Evil' ? 'bg-red-500/10 text-red-500' :
                                  'bg-amber-500/10 text-amber-500'
                                }`}>
                                  {choice.alignment === 'Good' ? <ShieldCheck className="w-4 h-4" /> :
                                   choice.alignment === 'Evil' ? <Skull className="w-4 h-4" /> :
                                   <Zap className="w-4 h-4" />}
                                </div>
                                <div>
                                  <span className="text-sm font-bold block">{choice.text}</span>
                                  <span className="text-[10px] font-mono uppercase tracking-widest opacity-50">
                                    {choice.alignment === 'Good' ? '善倾向' : choice.alignment === 'Evil' ? '恶倾向' : '混沌倾向'}
                                  </span>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </button>
                          ))}
                        </div>

                        <div className="relative pt-4 border-t border-zinc-800/50">
                          <p className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest mb-3">或者，决定你自己的行动:</p>
                          <div className="relative">
                            <input 
                              type="text"
                              value={eventInput}
                              onChange={(e) => setEventInput(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && handleCustomEventAction()}
                              placeholder="输入你的自定义行动..."
                              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl py-3 pl-4 pr-12 text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
                            />
                            <button 
                              onClick={handleCustomEventAction}
                              disabled={isProcessing || !eventInput.trim()}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-zinc-800 text-emerald-500 rounded-lg hover:bg-emerald-500 hover:text-white transition-all disabled:opacity-50"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </motion.div>
          )}

          {phase === 'REINCARNATION' && (
            <motion.div 
              key="reincarnation"
              initial={{ opacity: 0, scale: 1.1 }}
              animate={{ opacity: 1, scale: 1 }}
              className="max-w-xl mx-auto text-center space-y-12 py-12"
            >
              <div className="space-y-4">
                <div className="w-20 h-20 bg-red-500/10 border border-red-500/20 rounded-full flex items-center justify-center mx-auto">
                  <Skull className="w-10 h-10 text-red-500" />
                </div>
                <h2 className="text-5xl font-black italic uppercase tracking-tighter">身份 <span className="text-red-500">消亡</span></h2>
                <p className="text-zinc-500 font-mono text-sm">你的躯壳已毁。多元宇宙重置。</p>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-8 space-y-6 text-left">
                <h3 className="text-xs font-mono text-zinc-600 uppercase tracking-widest border-b border-zinc-800 pb-4">轮回总结</h3>
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <p className="text-[10px] font-mono text-zinc-500 uppercase mb-1">身份</p>
                    <p className="font-bold">{loop?.identity_name}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-mono text-zinc-500 uppercase mb-1">生存时间</p>
                    <p className="font-bold">{loop?.day} 天</p>
                  </div>
                </div>
                <div className="pt-4">
                  <p className="text-[10px] font-mono text-zinc-500 uppercase mb-2">关键记忆</p>
                  <div className="space-y-2">
                    {gameState.history.slice(-3).map((h, i) => (
                      <p key={i} className="text-xs text-zinc-400 italic">...{h.split('->').pop()}</p>
                    ))}
                  </div>
                </div>
              </div>

              <button 
                onClick={resetGame}
                className="group flex items-center gap-3 px-10 py-4 bg-white text-black font-black uppercase italic tracking-tighter rounded-full hover:bg-emerald-500 hover:text-white transition-all mx-auto"
              >
                <RefreshCw className="w-5 h-5 group-hover:rotate-180 transition-transform duration-500" />
                开始下一次轮回
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Achievement Notification */}
      <AnimatePresence>
        {newAchievement && (
          <motion.div 
            initial={{ opacity: 0, x: 100 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 100 }}
            className="fixed top-6 right-6 z-[100] bg-zinc-900 border border-amber-500/50 p-4 rounded-2xl shadow-2xl flex items-center gap-4 max-w-sm"
          >
            <div className="p-3 bg-amber-500/10 rounded-xl">
              <Trophy className="w-6 h-6 text-amber-500" />
            </div>
            <div>
              <p className="text-[10px] font-mono text-amber-500 uppercase tracking-widest mb-1">达成成就！</p>
              <h4 className="font-bold text-sm">{newAchievement.title}</h4>
              <p className="text-xs text-zinc-500">{newAchievement.description}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Task List Modal */}
      <AnimatePresence>
        {showTasks && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTasks(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-3xl p-8 max-h-[80vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <ListTodo className="w-6 h-6 text-emerald-500" />
                  <h2 className="text-2xl font-black italic uppercase">当前任务</h2>
                </div>
                <button onClick={() => setShowTasks(false)} className="p-2 hover:bg-zinc-800 rounded-full transition-colors">
                  <X className="w-5 h-5 text-zinc-500" />
                </button>
              </div>

              <div className="grid gap-4">
                {tasks.length > 0 ? tasks.map((t, i) => (
                  <div key={i} className="p-6 bg-zinc-800/50 border border-zinc-700/50 rounded-2xl">
                    <div className="flex justify-between items-start mb-2">
                      <h4 className="font-bold text-lg">{t.title}</h4>
                      <span className="text-[10px] font-mono px-2 py-1 rounded bg-emerald-500/10 text-emerald-500 uppercase tracking-widest">进行中</span>
                    </div>
                    <p className="text-sm text-zinc-400 mb-4">{t.description}</p>
                    {t.reward && (
                      <div className="flex items-center gap-2 text-[10px] font-mono text-amber-500 uppercase tracking-widest">
                        <Star className="w-3 h-3" />
                        <span>奖励: {t.reward}</span>
                      </div>
                    )}
                  </div>
                )) : (
                  <div className="text-center py-12 space-y-4 opacity-30">
                    <ListTodo className="w-12 h-12 mx-auto" />
                    <p className="font-mono text-sm uppercase tracking-widest">当前没有活跃任务</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Achievement List Modal */}
      <AnimatePresence>
        {showAchievements && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAchievements(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-3xl p-8 max-h-[80vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <Trophy className="w-6 h-6 text-amber-500" />
                  <h2 className="text-2xl font-black italic uppercase">成就收藏室</h2>
                </div>
                <button onClick={() => setShowAchievements(false)} className="p-2 hover:bg-zinc-800 rounded-full transition-colors">
                  <X className="w-5 h-5 text-zinc-500" />
                </button>
              </div>

              <div className="grid gap-4">
                {achievements.length > 0 ? achievements.map((a, i) => (
                  <div key={i} className="flex items-center gap-4 p-4 bg-zinc-800/50 border border-zinc-700/50 rounded-2xl">
                    <div className={`p-3 rounded-xl ${
                      a.rarity === 'Legendary' ? 'bg-purple-500/10' :
                      a.rarity === 'Epic' ? 'bg-orange-500/10' :
                      a.rarity === 'Rare' ? 'bg-blue-500/10' : 'bg-zinc-700/50'
                    }`}>
                      <Award className={`w-6 h-6 ${
                        a.rarity === 'Legendary' ? 'text-purple-500' :
                        a.rarity === 'Epic' ? 'text-orange-500' :
                        a.rarity === 'Rare' ? 'text-blue-500' : 'text-zinc-500'
                      }`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold">{a.title}</h4>
                        <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-zinc-700 text-zinc-400 uppercase tracking-widest">{a.rarity}</span>
                      </div>
                      <p className="text-xs text-zinc-500">{a.description}</p>
                    </div>
                  </div>
                )) : (
                  <div className="text-center py-12 space-y-4 opacity-30">
                    <Star className="w-12 h-12 mx-auto" />
                    <p className="font-mono text-sm uppercase tracking-widest">尚未解锁任何成就</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      <AnimatePresence>
        {showProfile && loop && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowProfile(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-3xl p-8 max-h-[85vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <User className="w-6 h-6 text-emerald-500" />
                  <h2 className="text-2xl font-black italic uppercase">个人档案</h2>
                </div>
                <button onClick={() => setShowProfile(false)} className="p-2 hover:bg-zinc-800 rounded-full transition-colors">
                  <X className="w-5 h-5 text-zinc-500" />
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="bg-zinc-800/30 border border-zinc-800/50 rounded-2xl p-6">
                    <h3 className="text-sm font-mono text-zinc-500 uppercase tracking-widest mb-4">身份信息</h3>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">当前身份</span>
                        <span className="text-xs font-bold text-zinc-300">{loop.identity_name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">真实姓名</span>
                        <span className="text-xs font-bold text-zinc-300">{JSON.parse(loop.state_json).identity?.name || '未知'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">年龄</span>
                        <span className="text-xs font-bold text-zinc-300">{JSON.parse(loop.state_json).identity?.age || '未知'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">社会身份</span>
                        <span className="text-xs font-bold text-zinc-300">{JSON.parse(loop.state_json).identity?.surface_identity || '未知'}</span>
                      </div>
                      {JSON.parse(loop.state_json).identity?.hidden_identity && (
                        <div className="flex justify-between">
                          <span className="text-xs text-zinc-500">隐藏身份</span>
                          <span className="text-xs font-bold text-purple-400">{JSON.parse(loop.state_json).identity?.hidden_identity}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">声望等级</span>
                        <span className="text-xs font-bold text-emerald-400">{gameState.reputation}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-xs text-zinc-500">存活天数</span>
                        <span className="text-xs font-bold text-zinc-300">{loop.day} 天</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-zinc-800/30 border border-zinc-800/50 rounded-2xl p-6">
                    <h3 className="text-sm font-mono text-zinc-500 uppercase tracking-widest mb-4">个人档案</h3>
                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">简介</span>
                        <p className="text-xs text-zinc-300 leading-relaxed">{JSON.parse(loop.state_json).identity?.bio || '无'}</p>
                      </div>
                      
                      {JSON.parse(loop.state_json).identity?.appearance && (
                        <div className="grid grid-cols-2 gap-4 bg-zinc-900/50 p-3 rounded-xl border border-zinc-800/50">
                          <div>
                            <span className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">外貌特征</span>
                            <p className="text-xs text-zinc-300">发型: {JSON.parse(loop.state_json).identity.appearance.hair}</p>
                            <p className="text-xs text-zinc-300">眼瞳: {JSON.parse(loop.state_json).identity.appearance.eyes}</p>
                          </div>
                          <div>
                            <span className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">外貌评分</span>
                            <p className="text-lg font-black text-amber-400">{JSON.parse(loop.state_json).identity.appearance.score}<span className="text-xs text-zinc-500 font-normal">/100</span></p>
                          </div>
                          <div className="col-span-2">
                            <p className="text-xs text-zinc-400 italic">"{JSON.parse(loop.state_json).identity.appearance.description}"</p>
                          </div>
                        </div>
                      )}

                      {JSON.parse(loop.state_json).identity?.relatives && JSON.parse(loop.state_json).identity.relatives.length > 0 && (
                        <div>
                          <span className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">已知亲属</span>
                          <div className="flex flex-wrap gap-2">
                            {JSON.parse(loop.state_json).identity?.relatives?.map((rel: string, idx: number) => (
                              <span key={idx} className="text-[10px] px-2 py-1 bg-zinc-800 text-zinc-300 rounded-md border border-zinc-700">{rel}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-zinc-800/30 border border-zinc-800/50 rounded-2xl p-6">
                    <h3 className="text-sm font-mono text-zinc-500 uppercase tracking-widest mb-4">好感度列表</h3>
                    <div className="space-y-3 max-h-48 overflow-y-auto custom-scrollbar pr-2">
                      {Object.entries(gameState.affinity).length > 0 ? (
                        Object.entries(gameState.affinity).map(([npc, value]) => (
                          <div key={npc} className="flex items-center justify-between">
                            <span className="text-xs font-bold text-zinc-300">{npc}</span>
                            <div className="flex items-center gap-2">
                              <div className="w-24 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full ${value >= 100 ? 'bg-purple-500' : value > 50 ? 'bg-emerald-500' : value < 0 ? 'bg-red-500' : 'bg-blue-500'}`}
                                  style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-zinc-500 w-6 text-right">{value}</span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-zinc-600 italic">暂无社交记录</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-800/30 border border-zinc-800/50 rounded-2xl p-6 flex flex-col h-full">
                  <h3 className="text-sm font-mono text-zinc-500 uppercase tracking-widest mb-4">事件历史</h3>
                  <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4">
                    {gameState.history.length > 0 ? (
                      [...gameState.history].reverse().map((evt, i) => (
                        <div key={i} className="relative pl-4 border-l border-zinc-800">
                          <div className="absolute w-2 h-2 bg-zinc-700 rounded-full -left-[4.5px] top-1.5" />
                          <p className="text-xs text-zinc-400 leading-relaxed">{evt}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-zinc-600 italic">暂无事件记录</p>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Archives Modal */}
      <AnimatePresence>
        {showArchives && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowArchives(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-4xl bg-zinc-900 border border-zinc-800 rounded-3xl p-8 max-h-[85vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <BookOpen className="w-6 h-6 text-amber-500" />
                  <h2 className="text-2xl font-black italic uppercase">封存档案</h2>
                </div>
                <button onClick={() => setShowArchives(false)} className="p-2 hover:bg-zinc-800 rounded-full transition-colors">
                  <X className="w-5 h-5 text-zinc-500" />
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                {sealedArchives.length > 0 ? sealedArchives.map((archive) => {
                  const state = JSON.parse(archive.state_json);
                  return (
                    <div 
                      key={archive.id} 
                      className={`p-6 bg-zinc-800/30 border rounded-2xl transition-all cursor-pointer ${
                        selectedArchiveId === archive.id ? 'border-amber-500 bg-amber-500/5' : 'border-zinc-700/50 hover:border-zinc-500'
                      }`}
                      onClick={() => setSelectedArchiveId(archive.id === selectedArchiveId ? null : archive.id)}
                    >
                      <div className="flex justify-between items-start mb-4">
                        <div>
                          <h4 className="font-bold text-lg text-amber-400">{archive.identity_name}</h4>
                          <span className="text-[10px] font-mono px-2 py-1 rounded bg-zinc-800 text-zinc-400 uppercase tracking-widest mt-2 inline-block">
                            {archive.mode === 'Normal' ? '主宇宙' : '黑暗多元宇宙'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-mono text-zinc-500">存活天数</span>
                          <p className="font-bold text-zinc-300">{archive.death_day}</p>
                        </div>
                      </div>
                      
                      <div className="space-y-2 mb-4">
                        <p className="text-xs text-zinc-400 line-clamp-2 italic">"{archive.world_impact}"</p>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-4 border-t border-zinc-800/50">
                        <div>
                          <span className="text-[10px] font-mono text-zinc-500 uppercase">最终声望</span>
                          <p className="text-sm font-bold text-emerald-400">{state.reputation || 0}</p>
                        </div>
                        <div>
                          <span className="text-[10px] font-mono text-zinc-500 uppercase">结识人物</span>
                          <p className="text-sm font-bold text-zinc-300">{Object.keys(state.affinity || {}).length}</p>
                        </div>
                      </div>

                      {selectedArchiveId === archive.id && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          className="mt-6 pt-4 border-t border-amber-500/20"
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowArchives(false);
                              // We just set selectedArchiveId, user still needs to select mode and identity to inherit
                              // But wait, if they inherit, they should just go to identity select with this archive selected
                            }}
                            className="w-full py-3 bg-amber-500/10 hover:bg-amber-500 hover:text-white text-amber-500 rounded-xl transition-all font-bold text-sm uppercase tracking-widest"
                          >
                            继承此档案的意志
                          </button>
                        </motion.div>
                      )}
                    </div>
                  );
                }) : (
                  <div className="col-span-2 text-center py-16 space-y-4 opacity-30">
                    <BookOpen className="w-12 h-12 mx-auto" />
                    <p className="font-mono text-sm uppercase tracking-widest">尚未封存任何档案</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Avatar Zoom Modal */}
      <AnimatePresence>
        {isAvatarZoomed && loop && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAvatarZoomed(false)}
              className="absolute inset-0 bg-black/90 backdrop-blur-xl cursor-zoom-out"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.8, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              className="relative z-10 max-w-2xl w-full aspect-square bg-zinc-900 border-4 border-zinc-800 rounded-3xl overflow-hidden shadow-2xl"
              onClick={() => setIsAvatarZoomed(false)}
            >
              <img 
                src={JSON.parse(loop.state_json).identity?.avatar_url || `https://picsum.photos/seed/${loop.identity_name}/800/800?grayscale`} 
                className="w-full h-full object-cover cursor-zoom-out"
                referrerPolicy="no-referrer"
              />
              <div className="absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                <h2 className="text-4xl font-black italic uppercase text-white drop-shadow-lg">{loop.identity_name}</h2>
                <p className="text-sm font-mono text-zinc-300 uppercase tracking-widest mt-2 drop-shadow-md">
                  {JSON.parse(loop.state_json).identity?.appearance?.description || '未知外貌'}
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer Info */}
      <footer className="fixed bottom-6 left-6 right-6 flex justify-between items-center pointer-events-none opacity-30">
        <div className="text-[10px] font-mono uppercase tracking-[0.3em] text-zinc-500">
          多元宇宙协议 v2.5
        </div>
        <div className="flex gap-4">
           <div className="flex items-center gap-2">
             <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
             <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">时间线稳定</span>
           </div>
        </div>
      </footer>
    </div>
  );
}
