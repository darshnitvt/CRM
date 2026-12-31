/**
 * The top of a screen: its name, a line of explanation, and the buttons that
 * belong to the whole page. The design's .panel-head, at page size.
 *
 * It sets no margin of its own: the shell's main column spaces everything on a
 * page apart evenly, so the header is simply the first child in that column.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-[30px] leading-[1.15]">{title}</h1>
        {description ? (
          <p className="mt-0.5 max-w-2xl text-sm text-[var(--text-muted)]">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap gap-2.5 max-[621px]:w-full max-[621px]:[&>*]:flex-auto">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
