import type { JSX } from "solid-js";

type Props = { size?: number };

function svg(props: Props, children: JSX.Element): JSX.Element {
  const s = props.size ?? 16;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconNote = (p: Props) => svg(p, <path d="M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3" />);

export const IconGlobe = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M2.4 8h11.2M8 2.4c1.9 1.8 1.9 9.4 0 11.2M8 2.4c-1.9 1.8-1.9 9.4 0 11.2" />
    </>,
  );

export const IconPen = (p: Props) =>
  svg(p, <path d="M3.5 12.5l7-7a1.9 1.9 0 0 1 2.7 2.7l-7 7-3.4.7z" />);

export const IconSearch = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="7.2" cy="7.2" r="4.2" />
      <path d="M10.3 10.3l3.2 3.2" />
    </>,
  );

export const IconList = (p: Props) => svg(p, <path d="M3 4.5h10M3 8h7M3 11.5h9" />);

export const IconLinks = (p: Props) =>
  svg(
    p,
    <>
      <path d="M6.4 9.6l3.2-3.2" />
      <path d="M8.6 5l1-1a2.3 2.3 0 0 1 3.3 3.3l-1 1M7.4 11l-1 1a2.3 2.3 0 0 1-3.3-3.3l1-1" />
    </>,
  );

export const IconPlus = (p: Props) => svg(p, <path d="M8 3.5v9M3.5 8h9" />);

export const IconFolder = (p: Props) => svg(p, <path d="M2.5 4.5h4l1.4 1.8h5.6v6.2h-11z" />);

export const IconSave = (p: Props) =>
  svg(
    p,
    <>
      <path d="M3 2.5h7.5L13 5v8.5H3z" />
      <path d="M5.5 2.5v3.2h4.2V2.5M5.5 10.5h5" />
    </>,
  );

export const IconGit = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="5" cy="4" r="1.6" />
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="11" cy="7" r="1.6" />
      <path d="M5 5.6v4.8M9.6 7.9c-2 .3-3.6 1.2-4.1 2.6" />
    </>,
  );

export const IconSun = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1" />
    </>,
  );

export const IconMoon = (p: Props) =>
  svg(p, <path d="M12.6 9.4A5.2 5.2 0 0 1 6.6 3.4 5.2 5.2 0 1 0 12.6 9.4Z" />);

export const IconBranch = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="5" cy="3.6" r="1.5" />
      <circle cx="5" cy="12.4" r="1.5" />
      <circle cx="11" cy="6" r="1.5" />
      <path d="M5 5.1v5.8M9.6 7.1c-2 .4-3.6 1.3-4.2 3" />
    </>,
  );

export const IconChevron = (p: Props) => svg(p, <path d="M6 4l4 4-4 4" />);

export const IconX = (p: Props) => svg(p, <path d="M4 4l8 8M12 4l-8 8" />);

export const IconMinus = (p: Props) => svg(p, <path d="M3.5 8h9" />);

export const IconSquare = (p: Props) => svg(p, <rect x="4" y="4" width="8" height="8" rx="1" />);

export const IconCommand = (p: Props) => svg(p, <path d="M3 6h10M3 10h6" />);
