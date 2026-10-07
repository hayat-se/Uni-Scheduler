# HOD Timetable View Fix

## Issue
HOD couldn't see published timetables when clicking notification links. The notification link included a `?section={id}` query parameter, but the HOD TimetablePage wasn't reading it.

## Root Cause
The HOD TimetablePage component was not:
1. Importing `useSearchParams` from react-router-dom
2. Reading the `section` query parameter from the URL
3. Automatically selecting the correct semester and section based on the URL parameter

## Solution Implemented

### 1. Added URL Query Parameter Support
- Imported `useSearchParams` from react-router-dom
- Added logic to read `?section={id}` from URL

### 2. Smart Semester Selection
When a section ID is provided in the URL:
- Query the database to find which semester the section belongs to
- Automatically select that semester
- Then select the section from the URL

### 3. Fallback Behavior
If the section from URL doesn't exist or isn't found:
- Default to the most recent semester
- Default to the first section in that semester

## Code Changes

### File: `src/pages/hod/TimetablePage.jsx`

**Added import:**
```javascript
import { useSearchParams } from 'react-router-dom'
```

**Added to component:**
```javascript
const [searchParams] = useSearchParams()
```

**Updated `fetchSemesters` function:**
- Now checks for `section` query parameter
- Finds the semester that contains that section
- Automatically selects the correct semester

**Updated `fetchSections` function:**
- Now checks for `section` query parameter
- Automatically selects the section if it exists in the current semester

## Testing Steps

1. **As Coordinator:**
   - Create and publish a timetable for a section
   - Verify notification is sent

2. **As HOD:**
   - Click the notification
   - Should be taken to HOD timetable page
   - Should automatically show the correct semester and section
   - Should see the published timetable

## Expected Behavior

✅ HOD clicks notification → Correct semester is selected  
✅ HOD clicks notification → Correct section is selected  
✅ HOD sees the published timetable immediately  
✅ If section doesn't exist, defaults to most recent semester/section  

## Related Files
- `src/pages/hod/TimetablePage.jsx` - Fixed to handle URL parameters
- `src/pages/coordinator/TimetablePage.jsx` - Sends notifications with correct links

## Notes
- The chrome-extension errors in console are unrelated (browser extension issue)
- HOD can only see **published** timetables (is_published = true)
- HOD has read-only access to timetables
- HOD can also review pending changes if approval workflow is enabled
