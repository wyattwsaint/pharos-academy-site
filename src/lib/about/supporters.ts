/**
 * The supporters thanked on Give and Volunteer (#333). A list, so a second
 * supporter is one more entry. Copy says thank you only: no stated role and no
 * link to the firm (maintainer ruling on #333).
 */
export type Supporter = {
  name: string;
  /** A committed web image under `public/`, never the PDF the school sent. */
  logo: string;
  /** The file's own pixel size, so the page reserves the right box. */
  width: number;
  height: number;
  alt: string;
};

/** The closing band's heading, title case per `docs/house-style.md`. */
export const SUPPORTERS_HEADING = 'Thank You to Our Supporters';

/** One line of thanks, in the school's voice. */
export const SUPPORTERS_THANKS = 'We are grateful to everyone who helps Pharos Academy grow.';

export const SUPPORTERS: readonly Supporter[] = [
  {
    name: 'Cohick and Associates',
    // Rendered from the school's PDF (one embedded raster, so no vectors), at
    // 2x the size the page shows it. Not cropped or recolored.
    logo: '/supporters/cohick-and-associates.png',
    width: 640,
    height: 602,
    alt: 'Cohick and Associates logo',
  },
];
