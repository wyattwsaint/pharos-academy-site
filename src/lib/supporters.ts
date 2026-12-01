/**
 * The supporters thanked on Give and Volunteer (#333). A list, so a second
 * supporter is one more entry. Copy says thank you only: no stated role and no
 * link to the firm (maintainer ruling on #333).
 */
export interface Supporter {
  name: string;
  /** A committed web image under `public/`, never the PDF the school sent. */
  logo: string;
  /** The file's own pixel size, so the page reserves the right box. */
  width: number;
  height: number;
  alt: string;
}

export const SUPPORTERS: Supporter[] = [
  {
    name: 'Cohick and Associates',
    // Rendered from the school's PDF (one embedded raster, so no vectors);
    // 640 px wide is 2x at the 200 px the page shows. Not cropped or recolored.
    logo: '/supporters/cohick-and-associates.png',
    width: 640,
    height: 602,
    alt: 'Cohick and Associates logo',
  },
];
