/** FASTO's mark: a light rounded tile with a black F and a quiet grey companion square.
 * Deliberately monochrome and identical in both themes; the tile's hairline keeps it visible
 * on a light surface. */
export function FastoLogo({ className = 'size-5' }: { className?: string }): React.JSX.Element {
  return (
    <svg viewBox="0 0 512 512" fill="none" className={className} aria-hidden="true">
      <rect x="20" y="20" width="472" height="472" rx="112" fill="#F4F4F5" />
      <rect
        x="22"
        y="22"
        width="468"
        height="468"
        rx="110"
        stroke="#0E0F11"
        strokeOpacity="0.14"
        strokeWidth="4"
      />
      <path
        d="M178 118 H358 C365 118 370 125 367 132 L344 180 C342 184 338 186 333 186 H238 V232 H324 C331 232 336 239 333 246 L312 290 C310 294 306 296 301 296 H238 V378 C238 387 231 394 222 394 H178 C169 394 162 387 162 378 V134 C162 125 169 118 178 118 Z"
        fill="#0E0F11"
      />
      <path
        d="M266 346 H334 C339 346 342 351 340 356 L326 386 C324 390 320 392 316 392 H266 C261 392 258 388 258 384 V354 C258 349 262 346 266 346 Z"
        fill="#9A9CA1"
      />
    </svg>
  )
}
