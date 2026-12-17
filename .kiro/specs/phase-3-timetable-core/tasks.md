# Implementation Tasks: Phase 3 - Timetable Core

## Task 1: Setup Base Component Structure
**Status**: completed  
**Requirements**: Req 1, Req 2  
**Description**: Create the base TimetablePage component with semester/section selection dropdowns and loading states.

### Acceptance Criteria
- [x] Replace placeholder in `src/pages/coordinator/TimetablePage.jsx` with functional component
- [x] Implement semester dropdown fetching from `semesters` table filtered by department_id
- [x] Implement section dropdown fetching from `sections` table filtered by selected semester
- [x] Add loading spinner during data fetches
- [x] Add empty state messages when no semesters or sections exist
- [x] Default to most recent semester on page load
- [x] Match existing component patterns from HOD timetable page

---

## Task 2: Implement Timetable Grid Display
**Status**: completed  
**Requirements**: Req 1  
**Description**: Build the weekly timetable grid UI with proper day/slot structure and Jumma Break handling.

### Acceptance Criteria
- [x] Create grid table with days as rows (Monday-Friday) and slots as columns (S1-S9)
- [x] Display Monday-Thursday with 9 slots each (8:30 AM - 5:25 PM)
- [x] Display Friday with 7 slots (4 morning + Jumma Break + 3 afternoon)
- [x] Render Friday slots F5-F6 as merged cell with "Jumma Break" label and green background
- [x] Display slot labels with slot number and time range (e.g., "S1 8:30-9:25")
- [x] Implement responsive design with horizontal scroll on mobile
- [x] Style grid with Tailwind CSS matching existing design patterns

---

## Task 3: Fetch and Display Timetable Slots
**Status**: completed  
**Requirements**: Req 1  
**Description**: Fetch timetable slots from database and display them in the grid with course information.

### Acceptance Criteria
- [x] Fetch timetable_slots for selected section from Supabase
- [x] Join with course_assignments, courses, teachers (users), and rooms tables
- [x] Display course short code, teacher name with title prefix, and room number in each slot
- [x] Handle multi-slot courses by merging cells (colSpan based on start_slot to end_slot)
- [x] Assign consistent colors to courses based on short code (use color map)
- [x] Display empty cells for unscheduled time slots
- [x] Update grid within 2 seconds of section selection

---

## Task 4: Create Slot Creation Modal
**Status**: completed  
**Requirements**: Req 3  
**Description**: Implement modal for creating new timetable slots when clicking empty grid cells.

### Acceptance Criteria
- [x] Open modal when coordinator clicks an empty grid cell
- [x] Pre-fill day and start_slot based on clicked cell
- [x] Display dropdown of active course_assignments for selected section
- [x] Display dropdown of active rooms for department
- [x] Display slot duration options based on course credit hours (1 CH: 3 slots, 2 CH: 2 slots, 3 CH: 1 or 2 slots)
- [x] Auto-populate recommended slot duration when course is selected
- [x] Add form validation for required fields
- [x] Style modal with Tailwind CSS matching existing modal patterns
- [x] Add cancel and submit buttons

---

## Task 5: Implement Basic Slot Creation (No Validation)
**Status**: completed  
**Requirements**: Req 3  
**Description**: Implement slot creation logic that inserts new slots into database without conflict validation.

### Acceptance Criteria
- [x] Submit form data to create new timetable_slot record in Supabase
- [x] Set section_id, day, start_slot, end_slot, room_id, course_assignment_id
- [x] Set is_published to false for new slots
- [x] Refresh grid after successful creation (within 500ms)
- [x] Display success toast notification
- [x] Handle database errors with error toast
- [x] Close modal after successful creation

---

## Task 6: Create Slot Edit/Delete Modal
**Status**: completed  
**Requirements**: Req 4, Req 5  
**Description**: Implement modal for editing and deleting existing timetable slots when clicking occupied cells.

### Acceptance Criteria
- [x] Open modal when coordinator clicks an occupied grid cell
- [x] Pre-populate form with current slot data (course, room, day, start_slot, end_slot)
- [x] Allow modification of all slot fields
- [x] Add "Delete" button with confirmation dialog
- [x] Implement update logic that modifies timetable_slot record
- [x] Implement delete logic that removes timetable_slot record
- [x] Refresh grid after successful update/delete (within 500ms)
- [x] Display success toast notifications
- [x] Handle database errors with error toast

---

## Task 7: Implement Teacher Conflict Detection
**Status**: completed  
**Requirements**: Req 6  
**Description**: Build validation logic to detect when a teacher is scheduled in multiple places at the same time.

### Acceptance Criteria
- [x] Create validateTeacherConflict function
- [x] Query timetable_slots for same teacher at same day/time across all sections
- [x] Check if teacher has overlapping slots (considering start_slot and end_slot ranges)
- [x] Return conflict error with message "Teacher [name] is already scheduled at [day] [time]"
- [x] Complete validation within 500ms
- [x] Exclude current slot when editing (check by slot ID)

---

## Task 8: Implement Room Conflict Detection
**Status**: completed  
**Requirements**: Req 7  
**Description**: Build validation logic to detect when a room is double-booked.

### Acceptance Criteria
- [x] Create validateRoomConflict function
- [x] Query timetable_slots for same room at same day/time across all sections
- [x] Check if room has overlapping slots (considering start_slot and end_slot ranges)
- [x] Return conflict error with message "Room [number] is already booked at [day] [time]"
- [x] Complete validation within 500ms
- [x] Exclude current slot when editing (check by slot ID)

---

## Task 9: Implement Section Conflict Detection
**Status**: completed  
**Requirements**: Req 8  
**Description**: Build validation logic to detect when a section has overlapping classes.

### Acceptance Criteria
- [x] Create validateSectionConflict function
- [x] Query timetable_slots for same section at same day/time
- [x] Check if section has overlapping slots (considering start_slot and end_slot ranges)
- [x] Return conflict error with message "Section [name] already has a class at [day] [time]"
- [x] Complete validation within 500ms
- [x] Exclude current slot when editing (check by slot ID)

---

## Task 10: Implement Jumma Break Validation
**Status**: completed  
**Requirements**: Req 9  
**Description**: Build validation logic to prevent scheduling during Friday prayer time.

### Acceptance Criteria
- [x] Create validateJummaBreak function
- [x] Check if day is Friday and slot range overlaps with slots 5 or 6
- [x] Return validation error with message "Cannot schedule classes during Jumma Break (Friday 12:30-2:30 PM)"
- [x] Prevent creation of any slot that includes Friday slot 5 or 6
- [x] Complete validation within 100ms

---

## Task 11: Implement Lab Course Scheduling Rules
**Status**: completed  
**Requirements**: Req 10  
**Description**: Build validation logic to enforce 3-consecutive-slot rule for lab courses.

### Acceptance Criteria
- [x] Create validateLabCourseRules function
- [x] Check if course credit hours = 1 and course_type = 'lab'
- [x] Verify slot spans exactly 3 consecutive time slots (end_slot - start_slot + 1 = 3)
- [x] Verify all slots are on the same day (inherent in single slot record)
- [x] Verify assigned room has type = 'lab'
- [x] Return error "Lab courses (1 CH) must be 3 consecutive slots on the same day in a lab room"
- [x] Complete validation within 200ms

---

## Task 12: Implement Theory 2 CH Scheduling Rules
**Status**: completed  
**Requirements**: Req 11  
**Description**: Build validation logic to enforce 2-consecutive-slot rule for 2 credit hour theory courses.

### Acceptance Criteria
- [x] Create validateTheory2CHRules function
- [x] Check if course credit hours = 2 and course_type = 'theory'
- [x] Verify slot spans exactly 2 consecutive time slots (end_slot - start_slot + 1 = 2)
- [x] Verify both slots are on the same day (inherent in single slot record)
- [x] Return error "Theory courses (2 CH) must be 2 consecutive slots on the same day"
- [x] Complete validation within 200ms

---

## Task 13: Implement Theory 3 CH Scheduling Rules
**Status**: completed  
**Requirements**: Req 12  
**Description**: Build validation logic to enforce split scheduling rule for 3 credit hour theory courses.

### Acceptance Criteria
- [x] Create validateTheory3CHRules function
- [x] Check if course credit hours = 3 and course_type = 'theory'
- [x] Query all slots for the same course_assignment_id in the section
- [x] Verify exactly 2 separate slot entries exist
- [x] Verify one slot spans 1 time slot and the other spans 2 consecutive time slots
- [x] Verify the two slots are on different days
- [x] Return error "Theory courses (3 CH) must be split: 1 slot on one day and 2 consecutive slots on another day"
- [x] Complete validation within 300ms

---

## Task 14: Integrate Validation into Slot Creation/Editing
**Status**: completed  
**Requirements**: Req 3, Req 4, Req 6-12  
**Description**: Wire up all validation functions to run before slot creation and editing operations.

### Acceptance Criteria
- [x] Create master validateSlot function that runs all validation checks
- [x] Call validateSlot before inserting new slot
- [x] Call validateSlot before updating existing slot
- [x] Display validation errors in modal (prevent submission)
- [x] Show all validation errors at once (not just first error)
- [x] Complete all validation within 1 second total
- [x] Allow form submission only when validation passes

---

## Task 15: Implement Conflict Highlighting
**Status**: completed  
**Requirements**: Req 13  
**Description**: Add visual indicators for slots with validation conflicts.

### Acceptance Criteria
- [x] Run validation on all displayed slots when grid loads
- [x] Store conflict information in component state
- [x] Display slots with conflicts with red border (border-red-500)
- [x] Add conflict count badge on conflicted slots
- [x] Implement tooltip on hover showing all conflict details
- [x] Update conflict highlighting within 500ms of any timetable change
- [x] Use Tailwind CSS for styling

---

## Task 16: Implement Conflict Heatmap
**Status**: completed  
**Requirements**: Req 14  
**Description**: Build conflict heatmap overlay with color-coded conflict density visualization.

### Acceptance Criteria
- [x] Add "Show Heatmap" toggle button in toolbar
- [x] Calculate conflict density for each day/slot combination
- [x] Display cells with 0 conflicts in green (bg-green-50)
- [x] Display cells with 1-2 conflicts in yellow (bg-yellow-100)
- [x] Display cells with 3+ conflicts in red (bg-red-200)
- [x] Show conflict count number in each heatmap cell
- [x] Update heatmap within 2 seconds of any timetable change
- [x] Toggle between normal view and heatmap view

---

## Task 17: Implement Audit Trail Logging
**Status**: completed  
**Requirements**: Req 19  
**Description**: Log all timetable changes to timetable_changes table for audit trail.

### Acceptance Criteria
- [x] Create logTimetableChange function
- [x] Insert record with change_type 'create' when slot is created
- [x] Insert record with change_type 'update' when slot is modified (store old_values and new_values as JSON)
- [x] Insert record with change_type 'delete' when slot is deleted (store old_values as JSON)
- [x] Record changed_by user ID, timestamp, and timetable_slot_id
- [x] Complete logging within 200ms without blocking main operation
- [x] Handle logging errors gracefully (don't block slot operations)

---

## Task 18: Implement Publish/Unpublish Functionality
**Status**: completed  
**Requirements**: Req 16, Req 17  
**Description**: Add ability to publish and unpublish timetables with conflict checking.

### Acceptance Criteria
- [x] Add "Publish Timetable" button when section is selected
- [x] Check for unresolved conflicts before publishing
- [x] Display warning dialog if conflicts exist (require confirmation)
- [x] Set is_published = true for all slots in section when publishing
- [x] Display success message with notification count
- [x] Add "Unpublish Timetable" button when timetable is published
- [x] Set is_published = false for all slots when unpublishing
- [x] Log publish/unpublish events to audit trail

---

## Task 19: Implement Publish Notifications
**Status**: completed  
**Requirements**: Req 16  
**Description**: Send notifications to teachers and HOD when timetable is published.

### Acceptance Criteria
- [x] Query all teachers assigned to courses in the published timetable
- [x] Query HOD of the department
- [x] Insert notification records for each teacher and HOD
- [x] Notification message: "Timetable published for [Section Name] - [Semester Name]"
- [x] Include link to timetable view in notification
- [x] Display count of notifications sent in success message
- [x] Handle notification errors gracefully (don't block publish operation)

---

## Task 20: Implement Timetable Duplication
**Status**: pending  
**Requirements**: Req 22  
**Description**: Add ability to duplicate timetable from one section to another.

### Acceptance Criteria
- [ ] Add "Duplicate Timetable" button when viewing section with published slots
- [ ] Display modal with dropdown of target sections (same semester)
- [ ] Copy all slots to target section when confirmed
- [ ] Set is_published = false for all duplicated slots
- [ ] Run validation on all duplicated slots
- [ ] Display warning if conflicts exist in target section
- [ ] Log duplication event to audit trail with source and target section IDs
- [ ] Refresh grid after successful duplication

---

## Task 21: Implement Bulk Slot Deletion
**Status**: completed  
**Requirements**: Req 23  
**Description**: Add ability to delete all slots for a section at once.

### Acceptance Criteria
- [x] Add "Clear All Slots" button when viewing section with slots
- [x] Display confirmation dialog with warning message
- [x] Delete all timetable_slots for selected section when confirmed
- [x] Update grid to show all empty cells within 1 second
- [x] Log bulk deletion event to audit trail with section ID and slot count
- [x] Display success toast notification

---

## Task 22: Implement Teacher Availability Integration
**Status**: in-progress (badge in the dropdown not done)  
**Requirements**: Req 24  
**Description**: Show teacher availability warnings when scheduling during unavailable times.

### Acceptance Criteria
- [x] Query teacher_availability table when creating/editing slot
- [x] Check if teacher has marked the time slot as unavailable
- [x] Display warning "Teacher [name] has marked this time as unavailable" (soft constraint)
- [x] Allow coordinator to proceed despite warning
- [ ] Display availability status badge in course assignment dropdown
- [x] Complete availability check within 300ms

---

## Task 23: Implement Timetable Statistics Panel
**Status**: pending  
**Requirements**: Req 27  
**Description**: Display statistics panel showing timetable quality metrics.

### Acceptance Criteria
- [ ] Calculate and display total scheduled hours
- [ ] Calculate and display total conflicts count
- [ ] Calculate and display room utilization percentage
- [ ] Calculate and display average daily teaching hours per teacher
- [ ] Display number of unscheduled course assignments
- [ ] Update statistics within 1 second of any timetable change
- [ ] Style panel with Tailwind CSS cards

---

## Task 24: Implement Undo/Redo Functionality
**Status**: pending  
**Requirements**: Req 28  
**Description**: Add undo/redo capability for recent timetable operations.

### Acceptance Criteria
- [ ] Maintain history of last 20 timetable operations in component state
- [ ] Add "Undo" and "Redo" buttons in toolbar
- [ ] Revert last operation when "Undo" is clicked (update grid within 500ms)
- [ ] Reapply last undone operation when "Redo" is clicked (update grid within 500ms)
- [ ] Disable "Undo" button when no operations can be undone
- [ ] Disable "Redo" button when no operations can be redone
- [ ] Clear redo history when new operation is performed

---

## Task 25: Implement Auto-Generate Integration (API Stub)
**Status**: pending  
**Requirements**: Req 15  
**Description**: Add auto-generate button with API integration stub (Python API to be implemented separately).

### Acceptance Criteria
- [ ] Add "Auto-Generate" button when section is selected
- [ ] Display confirmation dialog warning about replacing existing slots
- [ ] Prepare API request payload with section_id, course_assignments, rooms, and constraints
- [ ] Display loading indicator during generation (expected 10-30 seconds)
- [ ] Handle API response and validate all generated slots
- [ ] Replace existing slots with generated slots if validation passes
- [ ] Display error message if API fails or validation fails
- [ ] Log auto-generation event to audit trail
- [ ] Note: Python Genetic Algorithm API implementation is out of scope for this task

---

## Task 26: Implement PDF Export
**Status**: completed  
**Requirements**: Req 26  
**Description**: Add ability to export timetable to PDF for printing.

### Acceptance Criteria
- [x] Add "Export to PDF" button when viewing section with slots
- [x] Use a PDF generation library (e.g., jsPDF or react-pdf)
- [x] Generate PDF with timetable grid layout
- [x] Include section name, semester name, and generation date in header
- [x] Format PDF for A4 landscape orientation
- [x] Trigger browser download within 3 seconds
- [x] Handle PDF generation errors with error toast

---

## Task 27: Implement Special Groups Support
**Status**: pending  
**Requirements**: Req 20  
**Description**: Add support for scheduling courses for special groups within sections.

### Acceptance Criteria
- [ ] Add special_group_id field to slot creation/edit modal
- [ ] Display dropdown of special groups for selected section
- [ ] Modify section conflict validation to only check students in special group
- [ ] Display special group name badge on slots assigned to special groups
- [ ] Allow multiple slots at same time for different special groups
- [ ] Update grid display to show special group information

---

## Task 28: Implement Prerequisite Groups Support
**Status**: pending  
**Requirements**: Req 21  
**Description**: Add support for scheduling courses for prerequisite groups.

### Acceptance Criteria
- [ ] Add prerequisite_group_id field to slot creation/edit modal
- [ ] Display dropdown of prerequisite groups for selected section
- [ ] Modify section conflict validation to only check students in prerequisite group
- [ ] Display prerequisite group name badge on slots assigned to prerequisite groups
- [ ] Allow multiple slots at same time for different prerequisite groups
- [ ] Update grid display to show prerequisite group information

---

## Task 29: Implement HOD Approval Workflow Integration
**Status**: pending  
**Requirements**: Req 18  
**Description**: Integrate with HOD approval workflow when department autonomy is disabled.

### Acceptance Criteria
- [ ] Check department autonomy setting before slot operations
- [ ] Create timetable_changes record with status 'pending' when autonomy is disabled
- [ ] Store old_values and new_values in change record
- [ ] Display "Pending HOD Approval" badge on modified slots
- [ ] Show approval status and HOD review notes to coordinator
- [ ] Apply approved changes automatically
- [ ] Discard rejected changes
- [ ] Log approval workflow events to audit trail

---

## Task 30: Implement Mobile Responsive Design
**Status**: pending  
**Requirements**: Req 29  
**Description**: Optimize timetable interface for mobile devices.

### Acceptance Criteria
- [ ] Display grid in horizontally scrollable container on screens < 768px
- [ ] Maintain cell sizes and readability on mobile
- [ ] Stack filter controls vertically on mobile
- [ ] Display modals in full-screen mode on mobile
- [ ] Support touch gestures for scrolling and cell selection
- [ ] Test on iOS and Android devices
- [ ] Ensure all buttons and interactive elements are touch-friendly (min 44px tap target)

---

## Task 31: Performance Optimization and Testing
**Status**: pending  
**Requirements**: Req 30, NFR-7  
**Description**: Optimize performance and verify all performance requirements are met.

### Acceptance Criteria
- [ ] Verify timetable loads within 2 seconds for up to 50 slots
- [ ] Verify conflict validation completes within 1 second
- [ ] Verify heatmap updates within 2 seconds
- [ ] Verify UI interactions respond within 100ms
- [ ] Implement memoization for expensive calculations
- [ ] Optimize database queries with proper indexes
- [ ] Test concurrent editing by multiple coordinators
- [ ] Add loading states for all async operations
- [ ] Profile component render performance

---

## Task 32: Integration Testing and Bug Fixes
**Status**: pending  
**Requirements**: All  
**Description**: Comprehensive testing and bug fixing before deployment.

### Acceptance Criteria
- [ ] Test all CRUD operations (create, read, update, delete)
- [ ] Test all validation rules with edge cases
- [ ] Test conflict detection with overlapping scenarios
- [ ] Test publish/unpublish workflow
- [ ] Test audit trail logging
- [ ] Test with multiple semesters and sections
- [ ] Test with empty states (no semesters, no sections, no slots)
- [ ] Test error handling for database failures
- [ ] Test with different user roles (ensure only coordinators can edit)
- [ ] Fix all identified bugs and edge cases

---

**Total Tasks**: 32  
**Estimated Effort**: 8-10 weeks (assuming 1 developer)  
**Priority Order**: Tasks 1-6 (Foundation), Tasks 7-14 (Validation), Tasks 15-19 (Visualization & Publishing), Tasks 20-32 (Advanced Features)

**Document Status**: Initial Draft  
**Created**: 2025-01-30  
**Author**: Kiro AI Assistant
