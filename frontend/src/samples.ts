/**
 * Made-up letters that visitors can analyse with one click. The build copies
 * their text from data/synthetic-letters to samples/<id>.txt (see
 * local-files.ts), and the page makes them into PDFs dated shortly before the
 * visit (see sampleLetter.ts).
 */
export interface Sample {
  id: string
  /** The folder in data/synthetic-letters. */
  folder: string
  label: string
  /** What the analysis shows with this letter. */
  shows: string
}

export const SAMPLES: Sample[] = [
  {
    id: 'tax-assessment',
    folder: '01-tax-assessment',
    label: 'Tax assessment',
    shows: 'A payment date and an objection period',
  },
  {
    id: 'immigration-appointment',
    folder: '03-immigration-appointment',
    label: 'Immigration office appointment',
    shows: 'An appointment and what to bring',
  },
  {
    id: 'traffic-fine',
    folder: '07-traffic-fine',
    label: 'Traffic fine',
    shows: 'Deadlines that depend on dates the letter does not give',
  },
]

export function samplePath(sample: Sample): string {
  return `/samples/${sample.id}.txt`
}
