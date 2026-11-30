"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Alert, Spinner, StatusBadge, buttonClass } from "@/components/ui/primitives";
import type { Additions, Availability } from "@/lib/paths";
import { prerequisiteFor } from "@/lib/relation-form";
import { genderLabel } from "@/lib/ui";

export type AddKind = "father" | "mother" | "spouse" | "child" | "sibling";

export interface PopupNode {
  id: string;
  name: string;
  nasab: string;
  gender: "L" | "P";
  status: string;
  photo: string | null;
  birthYear: string | null;
  deathYear: string | null;
  add?: Additions;
}

interface Related {
  id: string;
  fullName: string;
  gender: "L" | "P";
  photo?: string | null;
}

interface PersonDetail {
  id: string;
  fullName: string;
  gender: "L" | "P";
  birthDate: string | null;
  deathDate: string | null;
  status: string;
  photo: string | null;
  family?: { name: string } | null;
  father: Related | null;
  mother: Related | null;
  children: Related[];
  spouses: { marriageId: string; person: Related }[];
}

const ADD_BUTTONS: { kind: AddKind; label: string; key: keyof Additions }[] = [
  { kind: "father", label: "Ayah", key: "fatherAdd" },
  { kind: "mother", label: "Ibu", key: "motherAdd" },
  { kind: "spouse", label: "Pasangan", key: "spouse" },
  { kind: "child", label: "Anak", key: "child" },
  { kind: "sibling", label: "Saudara", key: "sibling" },
];

export const ADD_LABEL: Record<AddKind, string> = { father: "Ayah", mother: "Ibu", spouse: "Pasangan", child: "Anak", sibling: "Saudara" };

export interface AddSlotContext {
  /** The person the new relative hangs on. */
  anchor: PopupNode;
  kind: AddKind;
  /** Closes the add section and returns to the person info. */
  back: () => void;
  /** Closes the whole popup. */
  close: () => void;
  /** Admins may enter an email so the new person receives a password setup mail. */
  canSetEmail?: boolean;
}

export interface PersonPopupProps {
  node: PopupNode;
  onClose: () => void;
  /** Called when an enabled add button is pressed. */
  onAdd?: (kind: AddKind) => void;
  /**
   * Extension point for the add form. When given, it is rendered inside the popup after the
   * user presses an add button. When absent, a placeholder text is shown.
   */
  renderAdd?: (ctx: AddSlotContext) => ReactNode;
  /** Open directly at the add actions (used by the "+" quick button). */
  startAtAdd?: boolean;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function dateText(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

export function PersonPopup({ node, onClose, onAdd, renderAdd, startAtAdd }: PersonPopupProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<PersonDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [addKind, setAddKind] = useState<AddKind | null>(null);
  const titleId = `popup-title-${node.id}`;

  // Fetch person info (the API already redacts what the actor may not see).
  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    setError(null);
    setDetail(null);
    setAddKind(null);
    fetch(`/api/persons/${encodeURIComponent(node.id)}`, { signal: ctl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error((body && body.error) || "Gagal memuat data orang");
        setDetail(body as PersonDetail);
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Gagal memuat data orang");
      })
      .finally(() => {
        if (!ctl.signal.aborted) setLoading(false);
      });
    return () => ctl.abort();
  }, [node.id]);

  // Focus in, restore on close, lock page scroll.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (startAtAdd) addRef.current?.scrollIntoView?.({ block: "center" });
  }, [startAtAdd, detail]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function press(kind: AddKind, a: Availability) {
    if (!a.allowed) return;
    setAddKind(kind);
    onAdd?.(kind);
  }

  const name = detail?.fullName || node.name;
  const birth = dateText(detail?.birthDate) || node.birthYear || "";
  const death = dateText(detail?.deathDate) || node.deathYear || "";
  const status = detail?.status ?? node.status;

  return (
    <div className="popup-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={dialogRef}
        className="popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="popup-head">
          <Avatar id={node.id} name={name} photo={detail?.photo ?? node.photo} size="xl" />
          <div className="popup-head-text">
            <h2 id={titleId} className="popup-title">{name}</h2>
            {node.nasab && <p className="popup-sub">{node.nasab}</p>}
            <div className="popup-badges"><StatusBadge status={status} /></div>
          </div>
          <button type="button" className="popup-close" onClick={onClose} aria-label="Tutup">×</button>
        </div>

        <div className="popup-body">
          <dl className="popup-facts">
            <dt>Jenis kelamin</dt><dd>{genderLabel(node.gender)}</dd>
            <dt>Lahir</dt><dd>{birth || "-"}</dd>
            <dt>Wafat</dt><dd>{death || "-"}</dd>
            {detail?.family?.name && (<><dt>Keluarga</dt><dd>{detail.family.name}</dd></>)}
          </dl>

          {loading && <p className="popup-loading"><Spinner /> Memuat data…</p>}
          {error && <Alert tone="error">{error}</Alert>}

          {detail && (
            <div className="popup-relations">
              <RelRow label="Ayah" people={detail.father ? [detail.father] : []} />
              <RelRow label="Ibu" people={detail.mother ? [detail.mother] : []} />
              <RelRow label="Pasangan" people={detail.spouses.map((s) => s.person)} />
              <RelRow label="Anak" people={detail.children} />
            </div>
          )}

          <div className="popup-actions">
            <Link className={buttonClass("secondary", true)} href={`/orang/${node.id}`}>Lihat detail</Link>
            <Link className={buttonClass("secondary", true)} href={`/bagan/${node.id}`}>Pusatkan bagan</Link>
          </div>

          <section className="popup-add" ref={addRef} aria-labelledby={`${titleId}-add`}>
            <h3 id={`${titleId}-add`} className="popup-add-title">Tambah ke bagan</h3>
            {!node.add ? (
              <p className="popup-hint">Penambahan tidak tersedia untuk orang ini.</p>
            ) : (
              <ul className="popup-add-list">
                {ADD_BUTTONS.map(({ kind, label, key }) => {
                  const a = node.add![key];
                  const reasonId = `${titleId}-${kind}-reason`;
                  return (
                    <li key={kind} className="popup-add-item">
                      <button
                        type="button"
                        className={buttonClass(addKind === kind ? "primary" : "secondary", true)}
                        disabled={!a.allowed}
                        aria-describedby={!a.allowed && a.reason ? reasonId : undefined}
                        aria-pressed={addKind === kind}
                        onClick={() => press(kind, a)}
                      >
                        + {label}
                      </button>
                      {!a.allowed && a.reason && <span id={reasonId} className="popup-reason">{a.reason}</span>}
                      {!a.allowed && (() => {
                        const pre = prerequisiteFor(kind, node.gender, a.reason);
                        const preKey = pre && ADD_BUTTONS.find((b) => b.kind === pre.kind)?.key;
                        if (!pre || !preKey || !node.add![preKey].allowed) return null;
                        return (
                          <button type="button" className={buttonClass("primary", true)} onClick={() => press(pre.kind, node.add![preKey])}>
                            {pre.label}
                          </button>
                        );
                      })()}
                    </li>
                  );
                })}
              </ul>
            )}
            {addKind && (
              <div className="popup-add-slot">
                {renderAdd ? (
                  renderAdd({ anchor: node, kind: addKind, back: () => setAddKind(null), close: onClose })
                ) : (
                  <p className="popup-hint">Formulir tambah {ADD_LABEL[addKind].toLowerCase()} belum tersedia di sini.</p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function RelRow({ label, people }: { label: string; people: Related[] }) {
  return (
    <div className="popup-rel">
      <span className="popup-rel-label">{label}</span>
      {people.length === 0 ? (
        <span className="popup-rel-empty">-</span>
      ) : (
        <ul className="popup-rel-list">
          {people.map((p) => (
            <li key={p.id}>
              <Link href={`/bagan/${p.id}`}>{p.fullName || "(menunggu verifikasi)"}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
