import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { useAuth } from "@/lib/auth";

export type CallStatus = "idle" | "calling" | "incoming" | "in_call";

interface ActiveCall {
  status: CallStatus;
  friend: Profile | null;
  callId: string | null;
  startedAt: Date | null;
}

interface CallCtx {
  call: ActiveCall;
  startCall: (friend: Profile) => void;
  acceptCall: () => void;
  declineCall: () => void;
  endCall: () => void;
}

const Ctx = createContext<CallCtx | undefined>(undefined);

const IDLE: ActiveCall = { status: "idle", friend: null, callId: null, startedAt: null };

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [call, setCall] = useState<ActiveCall>(IDLE);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const getChannelKey = (uid1: string, uid2: string) =>
    "call_" + [uid1, uid2].sort().join("_");

  const subscribe = useCallback(
    (friendId: string) => {
      if (!user) return;
      const key = getChannelKey(user.id, friendId);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
      }
      const ch = supabase
        .channel(key)
        .on("broadcast", { event: "call:invite" }, async (payload) => {
          if (payload.payload?.to !== user.id) return;
          const { data: friendProfile } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", payload.payload.from)
            .single();
          setCall({
            status: "incoming",
            friend: friendProfile as Profile,
            callId: payload.payload.callId,
            startedAt: null,
          });
        })
        .on("broadcast", { event: "call:accept" }, (payload) => {
          if (payload.payload?.to !== user.id) return;
          setCall((c) => ({ ...c, status: "in_call", startedAt: new Date() }));
        })
        .on("broadcast", { event: "call:decline" }, (payload) => {
          if (payload.payload?.to !== user.id) return;
          setCall(IDLE);
        })
        .on("broadcast", { event: "call:end" }, (payload) => {
          if (payload.payload?.to !== user.id) return;
          setCall(IDLE);
        })
        .subscribe();
      channelRef.current = ch;
    },
    [user]
  );

  // Subscribe to a global "inbox" channel for incoming calls
  useEffect(() => {
    if (!user) return;
    const inboxKey = `calls_inbox_${user.id}`;
    const ch = supabase
      .channel(inboxKey)
      .on("broadcast", { event: "call:invite" }, async (payload) => {
        if (payload.payload?.to !== user.id) return;
        const { data: friendProfile } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", payload.payload.from)
          .single();
        setCall({
          status: "incoming",
          friend: friendProfile as Profile,
          callId: payload.payload.callId,
          startedAt: null,
        });
        subscribe(payload.payload.from);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [user, subscribe]);

  const startCall = useCallback(
    (friend: Profile) => {
      if (!user) return;
      const callId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      subscribe(friend.id);

      // Notify the friend via their inbox channel
      const inboxKey = `calls_inbox_${friend.id}`;
      const inboxCh = supabase.channel(inboxKey);
      inboxCh.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          inboxCh.send({
            type: "broadcast",
            event: "call:invite",
            payload: { from: user.id, to: friend.id, callId },
          });
        }
      });

      setCall({ status: "calling", friend, callId, startedAt: null });
    },
    [user, subscribe]
  );

  const acceptCall = useCallback(() => {
    if (!user || !call.friend) return;
    channelRef.current?.send({
      type: "broadcast",
      event: "call:accept",
      payload: { from: user.id, to: call.friend.id },
    });
    setCall((c) => ({ ...c, status: "in_call", startedAt: new Date() }));
  }, [user, call.friend]);

  const declineCall = useCallback(() => {
    if (!user || !call.friend) return;
    channelRef.current?.send({
      type: "broadcast",
      event: "call:decline",
      payload: { from: user.id, to: call.friend.id },
    });
    setCall(IDLE);
  }, [user, call.friend]);

  const endCall = useCallback(() => {
    if (!user || !call.friend) return;
    channelRef.current?.send({
      type: "broadcast",
      event: "call:end",
      payload: { from: user.id, to: call.friend.id },
    });
    setCall(IDLE);
  }, [user, call.friend]);

  return (
    <Ctx.Provider value={{ call, startCall, acceptCall, declineCall, endCall }}>
      {children}
    </Ctx.Provider>
  );
}

export function useCalls() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCalls must be used within CallProvider");
  return c;
}
