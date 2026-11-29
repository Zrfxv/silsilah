DESIGN DECISIONS (owner: architect; follow these, record deviations in findings)

A. Chart shape
1. Marriage link: spouses are drawn adjacent on the same row, joined by a horizontal link line (the 'tali pernikahan'). A person with several spouses is placed between them (wife1 - husband - wife2, or husband1 - wife - husband2).
2. Children hang under the MOTHER only. Child edges start at the mother's card (bottom centre) and fan out through a shared bus line to siblings. The father gets no line to the child; he is connected only to his wife through the marriage link. Fallback: when the mother is not in the graph (unknown or filtered out) the child hangs from the father instead and the edge is marked fallback (dashed).
3. If a child has both father and mother but no Marriage row joins them, add an implicit spouse edge (id 'spouse:implicit:<fatherId>:<motherId>', implicit:true) so legacy data is still connected visually.
4. Siblings are shown: focus person's siblings (anyone sharing a father or mother) and siblings of every included ancestor (so uncles/aunts show, with their spouses). Siblings of the focus also show their descendants within `down`; siblings of ancestors are shown with spouses only.
5. Spouses of every included person are included at the same level, but a spouse's own parents are not expanded.
6. Home (beranda) chart: all blood relatives of the actor's person (all ancestors, then all descendants of those ancestors) plus spouses of all of them; superadmin may switch to all persons (query param cakupan=semua, cap 3000 nodes, show a notice when capped).

B. Add-flow ('alur') rules, enforced on the server by one pure function shared with the UI
- Nothing is created without an origin: every new person is created through addRelation from an existing anchor. createPerson (no anchor) stays only for superadmin/family_admin as the explicit 'akar pohon baru' exception, and it is documented as such.
- Parent: anchor must lack that parent (father or mother chosen by gender).
- Sibling: anchor must have at least one parent. NO placeholder parents are auto-created any more (this replaces the old behaviour). UI shows 'Tambahkan ayah atau ibu terlebih dahulu'. New sibling gets the anchor's father and mother (whichever exist).
- Child: the child gets two parents. From a female anchor: mother = anchor, father optional from her spouses (default when exactly one). From a male anchor: he must have at least one spouse (explicit marriage or co-parent of an existing child), mother = the chosen spouse. If none: UI shows 'Tambahkan istri terlebih dahulu'.
- Spouse: opposite gender, creates a Marriage row in the same transaction (or links an existing person, see D).
- When a person ends up with both father and mother and no Marriage between them, create a Marriage (married) automatically in the same transaction (addRelation parent/child/sibling and setParent).
- Cycle check (wouldCreateCycle) stays for every link to an existing person.

C. Role limits (earlier limit -> new rule -> reason). Members' allowed (anchorKin -> relations):
- self: parent, sibling, child, spouse (spouse and second parent were previously blocked)
- parent, grandparent, and any further ancestor (new Kin 'ancestor' for depth >= 3): parent, child, spouse (child of a grandparent is how an uncle/aunt is added; before only parent-of-parent was allowed)
- sibling, child, spouse, other: none (admins only, unchanged)
family_admin (own family) and superadmin: everything, unchanged.
Sibling no longer auto-creates placeholders; that is a deliberate conflict with the old behaviour and must be reported.

D. Linking an existing person (chosen from duplicate candidates)
Old canLinkExisting allowed only admins or the creator of the target, which makes duplicate detection useless for members. New rule: admins with full access, OR creator, OR (target.status === 'verified' AND target.familyId === anchor.familyId). Every link goes through markEdited on the record being changed (so a verified record returns to pending and cannot be self-approved), is audited, and passes the cycle check. Report this as a relaxed rule with the residual risk (kinship after linking grants edit/verify rights as before).

E. Duplicate detection
- Pure module src/lib/duplicates.ts: normalizeName (trim, lowercase, collapse spaces, strip diacritics and punctuation), classifyCandidates(input{fullName, fatherName?}, candidates[{id, fullName, fatherName|null, ...}]) -> each candidate marked 'match' (father name equal), 'unknown' (candidate has no known father), 'different' (known different father) or 'needs_father' (no father name given yet). Blocking = any candidate that is not 'different'.
- Server: GET /api/persons/duplicates?name=&fatherName=&gender= returns only candidates the actor may view (canViewPerson), ranked match > unknown > needs_father > different. addRelation and createPerson run the same check and return 409 with body {error, code:'DUPLICATE_CANDIDATES', candidates} unless the request has confirmNew:true or existingPersonId. When the relation itself fixes the new person's father (child under a male anchor or a father-known sibling) use that father's name automatically instead of asking.
- Hidden (not viewable) people never appear in candidates and never block, so existence is not leaked.
- UI: as soon as the name field has a same-name candidate (debounced check on typing, also on submit), show 'Sudah ada orang bernama X. Siapa nama ayahnya?' with a father-name input, the candidate list (avatar, nasab, birth year, status badge, fatherMatch highlight), buttons 'Ini orangnya, hubungkan' (sends existingPersonId) and 'Bukan, ini orang baru' (sends confirmNew:true). Submit is blocked until one choice is made.

E2. Photo-failure duplicate fix: the add form must never re-POST after the person was saved. If the photo upload fails after save, show the saved state plus a 'Coba unggah foto lagi' action bound to the new personId.

F. Chart UI
- Shared client component src/components/chart/FamilyChart.tsx: SVG links, absolutely positioned cards, pan (drag) and zoom (wheel, pinch where easy, +/- buttons), 'Pas layar' and 'Ke saya' buttons, keyboard accessible cards (button role), search box (normalized substring on name + nasab) with result dropdown that centres and highlights the node and dims the rest; empty result message.
- Click a card: popup (role=dialog, aria-modal, Esc and backdrop close, focus returned) with photo, name, nasab, gender, dates, status, family, father, mother, spouses, children (data from GET /api/persons/[id], which already redacts) and buttons: 'Lihat detail', 'Pusatkan bagan', plus the add actions below.
- Add actions per node (computed on the server per node into GraphNode.add = {fatherAdd, motherAdd, spouse, child, sibling} each {allowed:boolean, reason?:string}) from the SAME pure function used by the server check: src/lib/paths.ts availableAdditions(...). Disabled buttons show the reason as guidance. Small '+' quick buttons on the focused/selected node open the popup directly at the add form. When the actor's own person has no parents, show a guidance banner 'Mulai dari Anda: tambahkan ayah dan ibu' above the chart.
- Layout is pure (layoutGraph) and server-side; client receives positions. Overlap-free per row.
