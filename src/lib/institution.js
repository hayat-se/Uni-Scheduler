// Heading printed on exported timetables. Set these in .env (see .env.example)
// so the PDF carries your institution's name. The institution's official
// timetable template was not available, so the layout follows the usual
// university format: institution, department, class details, the weekly grid,
// a course table and signature lines.
export const INSTITUTION_NAME = (import.meta.env.VITE_INSTITUTION_NAME || '').trim()
export const INSTITUTION_TAGLINE = (import.meta.env.VITE_INSTITUTION_TAGLINE || '').trim()
