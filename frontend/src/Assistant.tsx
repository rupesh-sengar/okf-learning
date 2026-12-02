import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Markdown from "react-markdown";
import {
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  Clock3,
  History,
  LoaderCircle,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { api, post } from "./api";
import { useWorkspace } from "./context";
import type { Message, Thread } from "./types";
import { Badge } from "./ui";

const prompts = [
  {
    icon: Clock3,
    title: "What needs my attention?",
    text: "Find overdue tasks",
  },
  {
    icon: MessageSquare,
    title: "Catch me up on a project",
    text: "Summarize Customer portal",
  },
  {
    icon: BookOpen,
    title: "Find the release checklist",
    text: "What is our release checklist?",
  },
  {
    icon: Sparkles,
    title: "Give overdue work a nudge",
    text: "Find overdue tasks and propose follow-ups",
  },
];

export default function Assistant({
  prompt,
  onClose,
  onPromptConsumed,
}: {
  prompt: { text: string; nonce: number } | null;
  onClose: () => void;
  onPromptConsumed: () => void;
}) {
  const { data, refresh } = useWorkspace();
  const configured = data.assistant.configured;
  const providerName =
    data.assistant.provider === "deepseek" ? "DeepSeek" : "OpenAI";
  const client = useQueryClient();
  const storageKey = `orbit-thread:${data.user.id}`;
  const [threadId, setThreadId] = useState<string | null>(() =>
    sessionStorage.getItem(storageKey),
  );
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingText, setPendingText] = useState("");
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const lastPrompt = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const messages = useQuery({
    queryKey: ["messages", threadId],
    queryFn: () => api<Message[]>(`/chat/threads/${threadId}`),
    enabled: !!threadId,
  });
  const threads = useQuery({
    queryKey: ["threads", data.user.id],
    queryFn: () => api<Thread[]>("/chat/threads"),
    enabled: historyOpen,
  });
  async function send(text: string) {
    if (!text.trim() || pending || !configured) return;
    setPending(true);
    setPendingText(text);
    setInput("");
    setError("");
    setHistoryOpen(false);
    try {
      const result = await post<{ thread_id: string; message: Message }>(
        "/chat",
        { message: text, thread_id: threadId },
      );
      const userMessage: Message = {
        id: `local-${Date.now()}`,
        role: "user",
        content: text,
        tool_results: [],
        created_at: new Date().toISOString(),
      };
      client.setQueryData<Message[]>(
        ["messages", result.thread_id],
        (previous) => [...(previous || []), userMessage, result.message],
      );
      setThreadId(result.thread_id);
      sessionStorage.setItem(storageKey, result.thread_id);
      await client.invalidateQueries({ queryKey: ["threads", data.user.id] });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setInput(text);
    } finally {
      setPending(false);
      setPendingText("");
      textarea.current?.focus();
    }
  }
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (prompt && prompt.nonce !== lastPrompt.current && !pending) {
      lastPrompt.current = prompt.nonce;
      if (configured) void sendRef.current(prompt.text);
      else setInput(prompt.text);
      onPromptConsumed();
    }
  }, [prompt, pending, onPromptConsumed, configured]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.data, pending, error]);
  function reset() {
    setThreadId(null);
    sessionStorage.removeItem(storageKey);
    setInput("");
    setError("");
    setHistoryOpen(false);
  }
  return (
    <aside className="assistant-panel" aria-label="Orbit assistant">
      <div className="assistant-header">
        <span className="assistant-header-logo">
          <Sparkles size={19} />
        </span>
        <div>
          <strong>Orbit assistant</strong>
          <span>A little help, right here.</span>
        </div>
        <button
          className="icon-button"
          aria-label="Conversation history"
          onClick={() => setHistoryOpen(!historyOpen)}
          title="Conversation history"
          disabled={pending}
        >
          <History size={17} />
        </button>
        <button
          className="icon-button"
          aria-label="New conversation"
          onClick={reset}
          title="New conversation"
          disabled={pending}
        >
          <Plus size={18} />
        </button>
        <button
          className="icon-button assistant-close"
          aria-label="Close assistant"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </div>
      <div className="assistant-mode">
        <span className="green-dot" />
        {configured
          ? `${providerName} · ${data.assistant.model}`
          : `${providerName} setup required`}
        <span className="mode-badge">
          {configured ? "CONFIGURED" : "SETUP"}
        </span>
      </div>
      {historyOpen && (
        <div className="conversation-history">
          <div>
            <span className="field-label">YOUR CONVERSATIONS</span>
            <button
              className="icon-button"
              aria-label="Close history"
              onClick={() => setHistoryOpen(false)}
            >
              <X size={14} />
            </button>
          </div>
          {threads.isPending ? (
            <p className="muted">Loading conversations…</p>
          ) : threads.isError ? (
            <p className="error-message">{threads.error.message}</p>
          ) : !threads.data?.length ? (
            <p className="muted">A fresh start. Say hello below.</p>
          ) : (
            threads.data.map((t) => (
              <button
                className={t.id === threadId ? "selected" : ""}
                key={t.id}
                onClick={() => {
                  setThreadId(t.id);
                  sessionStorage.setItem(storageKey, t.id);
                  setHistoryOpen(false);
                }}
              >
                <MessageSquare size={14} />
                <span>{t.title}</span>
                {t.id === threadId && <Check size={13} />}
              </button>
            ))
          )}
        </div>
      )}
      <div className="assistant-scroll">
        {!configured && (
          <div className="assistant-setup">
            <span className="assistant-header-logo">
              <Braces size={22} />
            </span>
            <h2>Connect {providerName} to start</h2>
            <p>
              The model will choose tools and generate answers from your
              workspace data.
            </p>
            <ol>
              <li>
                Add your API key to the project's <code>.env</code> file.
              </li>
              <li>Restart the API, then refresh the connection below.</li>
            </ol>
            <pre>{`ASSISTANT_PROVIDER=${data.assistant.provider}\n${data.assistant.key_variable}=your-key\n${data.assistant.provider === "deepseek" ? "DEEPSEEK_MODEL" : "OPENAI_MODEL"}=${data.assistant.model}`}</pre>
            <p className="setup-key-note">
              Keep the key on the server. It is never sent to this browser.
            </p>
            <button className="button" onClick={() => void refresh()}>
              Refresh connection
            </button>
          </div>
        )}
        {configured && !threadId && !pending && (
          <div className="assistant-welcome">
            <div className="orbit-illustration">
              <div className="orbit-ellipse ellipse-one" />
              <div className="orbit-ellipse ellipse-two" />
              <div className="orbit-core">
                <Sparkles size={29} />
              </div>
              <span className="orbit-satellite satellite-one">
                <Check size={12} />
              </span>
              <span className="orbit-satellite satellite-two">
                <BookOpen size={12} />
              </span>
            </div>
            <span className="eyebrow">LESS SEARCHING. MORE DOING.</span>
            <h2>
              A little context.
              <br />A lot of possibilities.
            </h2>
            <p>
              I can help you make sense of your work
              <br />
              and figure out what comes next.
            </p>
            <div className="assistant-prompts">
              {prompts.map((p) => (
                <button key={p.title} onClick={() => send(p.text)}>
                  <span>
                    <p.icon size={16} />
                  </span>
                  {p.title}
                  <ChevronDown size={13} className="prompt-chevron" />
                </button>
              ))}
            </div>
            <div className="assistant-capabilities">
              <span>
                <Check size={12} />
                Workspace aware
              </span>
              <span>
                <ShieldCheck size={12} />
                You're in control
              </span>
            </div>
          </div>
        )}
        {threadId && messages.isLoading && (
          <div className="assistant-loading">
            <LoaderCircle size={17} className="spin" />
            Finding your conversation…
          </div>
        )}
        {messages.isError && threadId && (
          <div className="error-message">
            {messages.error.message}
            <button onClick={reset}>Start a new conversation</button>
          </div>
        )}
        {threadId &&
          messages.data?.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        {pending && (
          <>
            <div className="chat-message user-message">
              <div className="message-bubble">{pendingText}</div>
            </div>
            <div className="chat-message assistant-message">
              <span className="message-avatar">
                <Sparkles size={14} />
              </span>
              <div className="thinking">
                <LoaderCircle className="spin" size={14} />
                <span>{providerName} is working on your request…</span>
              </div>
            </div>
          </>
        )}
        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}
        <div ref={bottom} />
      </div>
      <div className="assistant-composer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <textarea
            ref={textarea}
            aria-label="Message Orbit"
            rows={2}
            placeholder={
              configured
                ? "Ask about your work…"
                : "Configure a model to start chatting"
            }
            value={input}
            disabled={pending || !configured}
            maxLength={8000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          <div className="composer-bottom">
            <span>
              <Braces size={13} />
              Connected to your workspace
            </span>
            <button
              className="send-button"
              aria-label="Send message"
              disabled={!input.trim() || pending || !configured}
            >
              {pending ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <Send size={15} />
              )}
            </button>
          </div>
        </form>
        <p>
          <ShieldCheck size={12} />
          Changes wait for human approval.
        </p>
      </div>
    </aside>
  );
}

function ChatMessage({ message }: { message: Message }) {
  const { data } = useWorkspace();
  if (message.role === "user")
    return (
      <div className="chat-message user-message">
        <div className="message-bubble">{message.content}</div>
      </div>
    );
  return (
    <div className="chat-message assistant-message">
      <span className="message-avatar">
        <Sparkles size={14} />
      </span>
      <div className="assistant-message-body">
        <span className="message-byline">
          Orbit<span>ASSISTANT</span>
        </span>
        <div className="markdown chat-markdown">
          <Markdown>{message.content}</Markdown>
        </div>
        {message.tool_results?.map((result, index) => {
          const proposal = data.proposals.find(
            (p) => p.id === result.proposal_id,
          );
          return (
            <details
              className="message-tool"
              key={`${result.trace_id}-${index}`}
            >
              <summary>
                <Braces size={13} />
                <span>{result.tool || "tool result"}</span>
                <Badge
                  value={
                    proposal?.status === "approved"
                      ? "approved"
                      : proposal?.status === "rejected"
                        ? "rejected"
                        : result.status
                  }
                />
              </summary>
              <pre>{JSON.stringify(result, null, 2)}</pre>
              {result.proposal_id && (
                <Link to="/approvals">Review in Approvals</Link>
              )}
            </details>
          );
        })}
      </div>
    </div>
  );
}
