import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  FileText,
  LoaderCircle,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { useWorkspace } from "../context";
import { api, post } from "../api";
import { Avatar, Empty, Modal, dateLabel } from "../ui";

export default function Knowledge() {
  const { data, ask, writable } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const okfPath = params.get("okf");
  const [query, setQuery] = useState("");
  const [create, setCreate] = useState(false);
  const documents = data.documents.filter((d) =>
    `${d.title} ${d.content} ${d.category}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const selected =
    documents.find((d) => d.id === params.get("doc")) || documents[0];
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CONTEXT IS EVERYTHING</div>
          <h1>
            Good knowledge, shared<span className="greeting-dot">.</span>
          </h1>
          <p>
            A home for the things your team knows. And the answers you need.
          </p>
        </div>
        {writable && (
          <button className="button primary" onClick={() => setCreate(true)}>
            <Plus size={16} />
            Add document
          </button>
        )}
      </div>
      <div className="knowledge-layout panel">
        <aside className="document-sidebar">
          <Link className="button" to="/knowledge?okf=index.md">
            <BookOpen size={16} />
            Browse OKF bundle
          </Link>
          <div className="search-input-wrap">
            <Search size={15} />
            <input
              aria-label="Search knowledge"
              placeholder="Find a document…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="document-list">
            {documents.map((d) => (
              <button
                className={!okfPath && selected?.id === d.id ? "selected" : ""}
                key={d.id}
                onClick={() => setParams({ doc: d.id })}
              >
                <span className={`document-type ${d.category.toLowerCase()}`}>
                  <FileText size={17} />
                </span>
                <span>
                  <strong>{d.title}</strong>
                  <small>{d.category}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="knowledge-note">
            <Sparkles size={16} />
            <span>
              Orbit can search these documents and link back to its sources.
            </span>
          </div>
        </aside>
        {okfPath ? (
          <OkfPage path={okfPath} />
        ) : selected ? (
          <article className="document-content">
            <div className="document-meta">
              <span className="category-pill">{selected.category}</span>
              <span>Updated {dateLabel(selected.created_at)}</span>
            </div>
            <div className="markdown document-markdown">
              <Markdown>{selected.content}</Markdown>
            </div>
            <div className="document-author">
              <Avatar
                user={data.users.find((u) => u.id === selected.author_id)}
                small
              />
              <span>
                Shared by{" "}
                {data.users.find((u) => u.id === selected.author_id)?.name}
              </span>
            </div>
            <button
              className="button document-ask"
              onClick={() =>
                ask(`What does our knowledge base say about ${selected.title}?`)
              }
            >
              <Sparkles size={15} />
              Ask Orbit about this
            </button>
          </article>
        ) : (
          <Empty
            icon={<BookOpen size={28} />}
            title="No documents found"
            detail="Try another search or share something your team should know."
          />
        )}
      </div>
      {create && (
        <Modal
          title="Share a little knowledge"
          subtitle="Write in Markdown. Orbit can search it immediately."
          onClose={() => setCreate(false)}
        >
          <DocumentForm onClose={() => setCreate(false)} />
        </Modal>
      )}
    </div>
  );
}

type OkfPageData = {
  path: string;
  body: string;
  kind: "index" | "log" | "concept";
  metadata: { title?: string; type?: string; okf_version?: string };
  status?: string;
  trust?: string;
  freshness?: string;
};

function okfLink(href: string, path: string) {
  if (
    href.startsWith("#") ||
    href.startsWith("//") ||
    /^[a-z][a-z0-9+.-]*:/i.test(href)
  ) {
    return defaultUrlTransform(href);
  }
  const root = "https://bundle.invalid/okf/";
  const base = new URL(path.split("/").map(encodeURIComponent).join("/"), root);
  try {
    const target = href.startsWith("/")
      ? new URL(href.slice(1), root)
      : new URL(href, base);
    if (target.origin !== base.origin || !target.pathname.startsWith("/okf/"))
      return "";
    const relative = decodeURIComponent(target.pathname.slice(5));
    const page =
      relative.endsWith("/") || !relative ? `${relative}index.md` : relative;
    return page.endsWith(".md")
      ? `/knowledge?okf=${encodeURIComponent(page)}${target.hash}`
      : "";
  } catch {
    return "";
  }
}

function OkfPage({ path }: { path: string }) {
  const { data, error, isPending } = useQuery({
    queryKey: ["okf", path],
    queryFn: () => api<OkfPageData>(`/okf?path=${encodeURIComponent(path)}`),
  });

  if (isPending) return <p className="document-content">Loading OKF page…</p>;
  if (error || !data)
    return (
      <p className="document-content" role="alert">
        {error?.message ?? "OKF page unavailable"}
      </p>
    );

  return (
    <article className="document-content">
      <div className="document-meta">
        <span className="category-pill">
          {data.metadata.type ??
            (data.metadata.okf_version
              ? `OKF ${data.metadata.okf_version}`
              : "OKF")}
        </span>
        {data.trust && (
          <span>
            {data.status} · {data.trust} · freshness {data.freshness}
          </span>
        )}
      </div>
      {data.metadata.title && <h2>{data.metadata.title}</h2>}
      <div className="markdown document-markdown">
        <Markdown
          remarkPlugins={[remarkGfm]}
          urlTransform={(url, key) =>
            key === "href" ? okfLink(url, data.path) : ""
          }
          components={{
            a: ({ href, children }) =>
              href?.startsWith("/knowledge?okf=") ? (
                <Link to={href}>{children}</Link>
              ) : href ? (
                <a href={href}>{children}</a>
              ) : (
                <span>{children}</span>
              ),
          }}
        >
          {data.body}
        </Markdown>
      </div>
      {data.kind === "concept" && (
        <details className="document-author">
          <summary>OKF frontmatter</summary>
          <pre>{JSON.stringify(data.metadata, null, 2)}</pre>
        </details>
      )}
    </article>
  );
}

function DocumentForm({ onClose }: { onClose: () => void }) {
  const { refresh, notify } = useWorkspace();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="record-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setPending(true);
        setError("");
        try {
          await post("/documents", Object.fromEntries(form));
          await refresh();
          notify("Knowledge shared. Orbit can find it now.");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Document title
        <input
          name="title"
          required
          maxLength={200}
          placeholder="A useful thing to know"
        />
      </label>
      <label>
        Category
        <select name="category">
          <option>General</option>
          <option>Engineering</option>
          <option>Design</option>
          <option>Operations</option>
        </select>
      </label>
      <label>
        Content
        <textarea
          name="content"
          required
          rows={12}
          placeholder={
            "# A little context\n\nShare what your team needs to know…"
          }
        />
      </label>
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
      <div className="form-footer">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button primary" disabled={pending}>
          {pending && <LoaderCircle size={15} className="spin" />}Publish
          document
        </button>
      </div>
    </form>
  );
}
