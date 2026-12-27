/** The island over the pad: land hexes in the sea, with a boat. Decoration only. */
export default function CatanIsland({ target }: { target: number }) {
  return (
    <div className="relative mb-3 h-33 overflow-hidden rounded-panel border border-border bg-catan-sea">
      <p className="relative max-w-28 px-4 pt-4 text-[16px] leading-[1.3] font-semibold text-text">
        First to {target} points
      </p>
      <svg aria-hidden="true" viewBox="0 0 210 132" className="absolute top-0 -right-3 h-33 w-52.5">
        <path
          d="M4 74q5-5 10 0t10 0m-10 38q5-5 10 0t10 0m148-88q5-5 10 0t10 0"
          className="fill-none stroke-catan-wave"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <polygon points="91,-3 117.9,12.5 117.9,43.5 91,59 64.1,43.5 64.1,12.5" className="fill-catan-sand" />
        <polygon points="91,5 110.9,16.5 110.9,39.5 91,51 71.1,39.5 71.1,16.5" className="fill-catan-forest" />
        <path
          d="m-7 9 5 10h-10zm13-4 6 11h-11zm-5 14 5 10H-4z"
          transform="translate(91 8)"
          className="fill-catan-tree"
        />
        <polygon points="133,-3 159.9,12.5 159.9,43.5 133,59 106.1,43.5 106.1,12.5" className="fill-catan-sand" />
        <polygon points="133,5 152.9,16.5 152.9,39.5 133,51 113.1,39.5 113.1,16.5" className="fill-catan-fields" />
        <path d="M124 38V22m9 16V22m9 16V22" className="stroke-catan-token-ink/50" strokeWidth="1.5" fill="none" />
        <polygon points="70,33 96.9,48.5 96.9,79.5 70,95 43.1,79.5 43.1,48.5" className="fill-catan-sand" />
        <polygon points="70,41 89.9,52.5 89.9,75.5 70,87 50.1,75.5 50.1,52.5" className="fill-catan-mountains" />
        <path d="m56 73 9-17 5 8 4-5 10 14z" className="fill-catan-rock" />
        <polygon points="112,33 138.9,48.5 138.9,79.5 112,95 85.1,79.5 85.1,48.5" className="fill-catan-sand" />
        <polygon points="112,41 131.9,52.5 131.9,75.5 112,87 92.1,75.5 92.1,52.5" className="fill-catan-desert" />
        <path
          d="M112 51a4.6 4.6 0 0 1 2.6 8.4c4 2 5 8 5.4 14h-16c.4-6 1.4-12 5.4-14a4.6 4.6 0 0 1 2.6-8.4z"
          className="fill-catan-token-ink/80"
        />
        <polygon points="154,33 180.9,48.5 180.9,79.5 154,95 127.1,79.5 127.1,48.5" className="fill-catan-sand" />
        <polygon points="154,41 173.9,52.5 173.9,75.5 154,87 134.1,75.5 134.1,52.5" className="fill-catan-pasture" />
        <ellipse cx="148" cy="59" rx="6.5" ry="4.6" className="fill-catan-token" />
        <circle cx="154" cy="57" r="2.4" className="fill-catan-token-ink" />
        <ellipse cx="158" cy="70" rx="6.5" ry="4.6" className="fill-catan-token" />
        <circle cx="164" cy="68" r="2.4" className="fill-catan-token-ink" />
        <polygon points="91,69 117.9,84.5 117.9,115.5 91,131 64.1,115.5 64.1,84.5" className="fill-catan-sand" />
        <polygon points="91,77 110.9,88.5 110.9,111.5 91,123 71.1,111.5 71.1,88.5" className="fill-catan-hills" />
        <path d="M79 103h11v6H79zm13 0h11v6H92zm-6-8h11v6H86z" className="fill-catan-brick" />
        <polygon points="133,69 159.9,84.5 159.9,115.5 133,131 106.1,115.5 106.1,84.5" className="fill-catan-sand" />
        <polygon points="133,77 152.9,88.5 152.9,111.5 133,123 113.1,111.5 113.1,88.5" className="fill-catan-forest" />
        <path
          d="m-7 9 5 10h-10zm13-4 6 11h-11zm-5 14 5 10H-4z"
          transform="translate(133 80)"
          className="fill-catan-tree"
        />
        <path d="M8 40h24l-5 8H13z" className="fill-catan-brick" />
        <path d="M19 38V20l11 15z" className="fill-catan-token stroke-catan-brick" />
      </svg>
    </div>
  );
}
