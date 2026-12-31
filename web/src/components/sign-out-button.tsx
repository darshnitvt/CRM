/**
 * Log out, at the end of the user row in the sidebar.
 *
 * The design draws it as a single icon, so the button says what it is through
 * its label rather than visible words. It stays a real form that posts to
 * /auth/signout: the route and the method are unchanged.
 */
export function SignOutButton() {
  return (
    <form action="/auth/signout" method="post" className="flex-none">
      <button
        type="submit"
        aria-label="Log out"
        title="Log out"
        className="grid size-11 place-items-center rounded-xl text-[var(--sidebar-text)] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--surface)]"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 3.500H4v13h4M12.500 6.500 16 10l-3.500 3.500M16 10H7.500" />
        </svg>
      </button>
    </form>
  );
}
