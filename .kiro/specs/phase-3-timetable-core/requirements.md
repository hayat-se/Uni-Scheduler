# Requirements Document: Phase 3 - Timetable Core

## Introduction

This document specifies the requirements for Phase 3 of the UniScheduler project, which implements the core timetable creation and management functionality for the Coordinator role. The system enables manual timetable creation via a weekly grid interface, automatic timetable generation using a Genetic Algorithm, real-time conflict detection and validation, and a comprehensive approval workflow. This phase builds upon the completed Phase 1 (Foundation with database, auth, admin portal) and Phase 2 (HOD Portal) to deliver the central scheduling capability of the UniScheduler system.

## Glossary

- **Timetable_System**: The complete timetable management subsystem including UI, validation, and persistence
- **Grid_Interface**: The interactive weekly calendar grid (Monday-Friday, 9 slots Mon-Thu, 7 slots Friday)
- **Conflict_Validator**: The real-time validation engine that detects scheduling conflicts
- **Heatmap_Generator**: The component that generates and displays the conflict heatmap overlay
- **Auto_Generator**: The Python-based Genetic Algorithm service for automatic timetable generation
- **Audit_Logger**: The component that records all timetable changes to the audit trail
- **Publish_Notifier**: The component that sends notifications when timetables are published
- **Slot**: A 55-minute time period with 5-minute transition time
- **Jumma_Break**: The mandatory Friday prayer break from 12:30-2:30 PM (slots F5-F6)
- **Lab_Course**: A 1 credit hour course requiring 3 consecutive slots in a lab room
- **Theory_2CH**: A 2 credit hour theory course requiring 2 consecutive slots
- **Theory_3CH**: A 3 credit hour theory course requiring split scheduling (1 slot + 2 consecutive slots on different days)
- **Section**: A group of students taking courses together
- **Special_Group**: A subset of a section for elective courses
- **Prerequisite_Group**: A subset of a section based on prerequisite completion
- **Course_Assignment**: The mapping of a teacher to a course for a specific section
- **Conflict**: A scheduling violation (teacher/room/section double-booking or rule violation)
- **Heatmap**: A color-coded overlay (Green/Yellow/Red) showing conflict density
- **Approval_Workflow**: The HOD review process for timetable changes when department autonomy is disabled

## Requirements

### Requirement 1: Timetable Grid Display

**User Story:** As a Coordinator, I want to view a weekly timetable grid, so that I can see the complete schedule at a glance.

#### Acceptance Criteria

1. THE Grid_Interface SHALL display a weekly calendar with days as rows and time slots as columns
2. THE Grid_Interface SHALL display Monday through Thursday with 9 slots each (8:30 AM - 5:25 PM)
3. THE Grid_Interface SHALL display Friday with 7 slots (4 morning slots, Jumma Break, 3 afternoon slots)
4. THE Grid_Interface SHALL display slot labels showing slot number and time range (e.g., "S1 8:30-9:25")
5. THE Grid_Interface SHALL display Friday slots F5-F6 as a merged cell labeled "Jumma Break" with green background
6. WHEN a course is scheduled, THE Grid_Interface SHALL display the course short code, teacher name with title prefix, and room number
7. WHEN a course spans multiple consecutive slots, THE Grid_Interface SHALL merge the cells and display the course information once
8. THE Grid_Interface SHALL assign consistent colors to courses based on their short code
9. THE Grid_Interface SHALL display empty cells for unscheduled time slots

### Requirement 2: Semester and Section Selection

**User Story:** As a Coordinator, I want to select a semester and section, so that I can view and edit the appropriate timetable.

#### Acceptance Criteria

1. THE Timetable_System SHALL display a dropdown list of all semesters for the Coordinator's department
2. THE Timetable_System SHALL display a dropdown list of all sections for the selected semester
3. WHEN the Coordinator selects a semester, THE Timetable_System SHALL load all sections for that semester within 1 second
4. WHEN the Coordinator selects a section, THE Timetable_System SHALL load the timetable for that section within 2 seconds
5. WHEN no semesters exist, THE Timetable_System SHALL display a message "No semesters found" with a link to create one
6. WHEN no sections exist for a semester, THE Timetable_System SHALL display a message "No sections found" with a link to create sections
7. THE Timetable_System SHALL default to the most recently created semester on page load

### Requirement 3: Manual Slot Creation

**User Story:** As a Coordinator, I want to manually create timetable slots by clicking on grid cells, so that I can build a custom schedule.

#### Acceptance Criteria

1. WHEN the Coordinator clicks an empty cell, THE Timetable_System SHALL open a slot creation modal
2. THE Timetable_System SHALL display a dropdown of all active course assignments for the selected section
3. THE Timetable_System SHALL display a dropdown of all active rooms for the department
4. THE Timetable_System SHALL display slot duration options based on course credit hours (1 CH: 3 slots, 2 CH: 2 slots, 3 CH: 1 or 2 slots)
5. WHEN the Coordinator selects a course assignment, THE Timetable_System SHALL pre-fill the recommended slot duration
6. WHEN the Coordinator submits the form, THE Conflict_Validator SHALL validate the slot before creation
7. IF validation passes, THE Timetable_System SHALL create the slot and update the grid within 500 milliseconds
8. IF validation fails, THE Timetable_System SHALL display conflict details and prevent slot creation
9. THE Audit_Logger SHALL record the slot creation with timestamp, user ID, and slot details

### Requirement 4: Manual Slot Editing

**User Story:** As a Coordinator, I want to edit existing timetable slots, so that I can correct scheduling mistakes.

#### Acceptance Criteria

1. WHEN the Coordinator clicks an occupied cell, THE Timetable_System SHALL open a slot editing modal
2. THE Timetable_System SHALL pre-populate the modal with current slot data (course, room, time)
3. THE Timetable_System SHALL allow modification of course assignment, room, day, start slot, and end slot
4. WHEN the Coordinator submits changes, THE Conflict_Validator SHALL validate the modified slot
5. IF validation passes, THE Timetable_System SHALL update the slot and refresh the grid within 500 milliseconds
6. IF validation fails, THE Timetable_System SHALL display conflict details and prevent the update
7. THE Audit_Logger SHALL record the slot modification with old values, new values, timestamp, and user ID

### Requirement 5: Manual Slot Deletion

**User Story:** As a Coordinator, I want to delete timetable slots, so that I can remove incorrect or obsolete entries.

#### Acceptance Criteria

1. WHEN the Coordinator clicks an occupied cell, THE Timetable_System SHALL display a delete button in the slot editing modal
2. WHEN the Coordinator clicks the delete button, THE Timetable_System SHALL display a confirmation dialog
3. WHEN the Coordinator confirms deletion, THE Timetable_System SHALL remove the slot and update the grid within 500 milliseconds
4. THE Audit_Logger SHALL record the slot deletion with old values, timestamp, and user ID

### Requirement 6: Teacher Conflict Detection

**User Story:** As a Coordinator, I want the system to detect teacher conflicts, so that I don't schedule a teacher in two places at once.

#### Acceptance Criteria

1. WHEN validating a slot, THE Conflict_Validator SHALL check if the assigned teacher has another slot at the same day and time
2. IF a teacher conflict exists, THE Conflict_Validator SHALL return a conflict error with message "Teacher [name] is already scheduled at [day] [time]"
3. THE Conflict_Validator SHALL check teacher conflicts across all sections in the department
4. THE Conflict_Validator SHALL complete teacher conflict validation within 500 milliseconds

### Requirement 7: Room Conflict Detection

**User Story:** As a Coordinator, I want the system to detect room conflicts, so that I don't double-book classrooms.

#### Acceptance Criteria

1. WHEN validating a slot, THE Conflict_Validator SHALL check if the assigned room has another slot at the same day and time
2. IF a room conflict exists, THE Conflict_Validator SHALL return a conflict error with message "Room [number] is already booked at [day] [time]"
3. THE Conflict_Validator SHALL check room conflicts across all sections in the department
4. THE Conflict_Validator SHALL complete room conflict validation within 500 milliseconds

### Requirement 8: Section Conflict Detection

**User Story:** As a Coordinator, I want the system to detect section conflicts, so that students don't have overlapping classes.

#### Acceptance Criteria

1. WHEN validating a slot, THE Conflict_Validator SHALL check if the section has another slot at the same day and time
2. IF a section conflict exists, THE Conflict_Validator SHALL return a conflict error with message "Section [name] already has a class at [day] [time]"
3. THE Conflict_Validator SHALL complete section conflict validation within 500 milliseconds

### Requirement 9: Jumma Break Validation

**User Story:** As a Coordinator, I want the system to prevent scheduling during Jumma break, so that Friday prayer time is protected.

#### Acceptance Criteria

1. WHEN validating a slot on Friday, THE Conflict_Validator SHALL check if the slot overlaps with slots F5 or F6 (12:30-2:30 PM)
2. IF a Jumma Break violation exists, THE Conflict_Validator SHALL return a validation error with message "Cannot schedule classes during Jumma Break (Friday 12:30-2:30 PM)"
3. THE Conflict_Validator SHALL prevent creation of any slot that includes Friday slot 5 or slot 6
4. THE Conflict_Validator SHALL complete Jumma Break validation within 100 milliseconds

### Requirement 10: Lab Course Scheduling Rules

**User Story:** As a Coordinator, I want the system to enforce lab course rules, so that lab courses are scheduled correctly.

#### Acceptance Criteria

1. WHEN validating a 1 credit hour lab course slot, THE Conflict_Validator SHALL verify the slot spans exactly 3 consecutive time slots
2. WHEN validating a 1 credit hour lab course slot, THE Conflict_Validator SHALL verify all 3 slots are on the same day
3. WHEN validating a 1 credit hour lab course slot, THE Conflict_Validator SHALL verify the assigned room has type "lab"
4. IF lab course rules are violated, THE Conflict_Validator SHALL return an error with message "Lab courses (1 CH) must be 3 consecutive slots on the same day in a lab room"
5. THE Conflict_Validator SHALL complete lab course validation within 200 milliseconds

### Requirement 11: Theory 2 CH Scheduling Rules

**User Story:** As a Coordinator, I want the system to enforce 2 credit hour theory course rules, so that these courses are scheduled correctly.

#### Acceptance Criteria

1. WHEN validating a 2 credit hour theory course slot, THE Conflict_Validator SHALL verify the slot spans exactly 2 consecutive time slots
2. WHEN validating a 2 credit hour theory course slot, THE Conflict_Validator SHALL verify both slots are on the same day
3. IF 2 CH theory course rules are violated, THE Conflict_Validator SHALL return an error with message "Theory courses (2 CH) must be 2 consecutive slots on the same day"
4. THE Conflict_Validator SHALL complete 2 CH theory course validation within 200 milliseconds

### Requirement 12: Theory 3 CH Scheduling Rules

**User Story:** As a Coordinator, I want the system to enforce 3 credit hour theory course rules, so that these courses are scheduled correctly.

#### Acceptance Criteria

1. WHEN validating a 3 credit hour theory course, THE Conflict_Validator SHALL verify the course has exactly 2 separate slot entries
2. WHEN validating a 3 credit hour theory course, THE Conflict_Validator SHALL verify one slot spans 1 time slot and the other spans 2 consecutive time slots
3. WHEN validating a 3 credit hour theory course, THE Conflict_Validator SHALL verify the two slots are on different days
4. IF 3 CH theory course rules are violated, THE Conflict_Validator SHALL return an error with message "Theory courses (3 CH) must be split: 1 slot on one day and 2 consecutive slots on another day"
5. THE Conflict_Validator SHALL complete 3 CH theory course validation within 300 milliseconds

### Requirement 13: Real-Time Conflict Display

**User Story:** As a Coordinator, I want to see conflicts highlighted in red, so that I can immediately identify scheduling problems.

#### Acceptance Criteria

1. WHEN a slot has validation conflicts, THE Grid_Interface SHALL display the slot with a red border
2. WHEN the Coordinator hovers over a conflicted slot, THE Grid_Interface SHALL display a tooltip showing all conflict details
3. THE Grid_Interface SHALL update conflict highlighting within 500 milliseconds of any timetable change
4. THE Grid_Interface SHALL display conflict count badge on conflicted slots showing number of conflicts

### Requirement 14: Conflict Heatmap Display

**User Story:** As a Coordinator, I want to see a conflict heatmap overlay, so that I can identify problematic time slots at a glance.

#### Acceptance Criteria

1. THE Timetable_System SHALL provide a toggle button to enable/disable the conflict heatmap overlay
2. WHEN the heatmap is enabled, THE Heatmap_Generator SHALL calculate conflict density for each time slot
3. THE Heatmap_Generator SHALL display cells with 0 conflicts in green (background: green-50)
4. THE Heatmap_Generator SHALL display cells with 1-2 conflicts in yellow (background: yellow-100)
5. THE Heatmap_Generator SHALL display cells with 3 or more conflicts in red (background: red-200)
6. THE Heatmap_Generator SHALL update the heatmap within 2 seconds of any timetable change
7. THE Heatmap_Generator SHALL display conflict count numbers in each heatmap cell

### Requirement 15: Auto-Generate Timetable

**User Story:** As a Coordinator, I want to automatically generate a timetable using AI, so that I can save time on manual scheduling.

#### Acceptance Criteria

1. THE Timetable_System SHALL display an "Auto-Generate" button when a section is selected
2. WHEN the Coordinator clicks "Auto-Generate", THE Timetable_System SHALL display a confirmation dialog with warning about replacing existing slots
3. WHEN the Coordinator confirms, THE Auto_Generator SHALL send a request to the Python Genetic Algorithm API
4. THE Auto_Generator SHALL send section ID, course assignments, rooms, and scheduling constraints to the API
5. WHEN the API returns a generated timetable, THE Timetable_System SHALL validate all generated slots
6. IF validation passes, THE Timetable_System SHALL replace all existing slots with generated slots
7. IF validation fails, THE Timetable_System SHALL display error details and retain existing slots
8. THE Timetable_System SHALL display a loading indicator during generation (expected duration: 10-30 seconds)
9. THE Audit_Logger SHALL record the auto-generation event with timestamp, user ID, and number of slots created

### Requirement 16: Timetable Publishing

**User Story:** As a Coordinator, I want to publish the timetable, so that teachers and HOD can view the finalized schedule.

#### Acceptance Criteria

1. THE Timetable_System SHALL display a "Publish Timetable" button when a section is selected
2. WHEN the Coordinator clicks "Publish Timetable", THE Conflict_Validator SHALL check for any unresolved conflicts
3. IF conflicts exist, THE Timetable_System SHALL display a warning dialog listing all conflicts and require confirmation
4. WHEN the Coordinator confirms publishing, THE Timetable_System SHALL set is_published flag to true for all slots in the section
5. THE Publish_Notifier SHALL send notifications to all teachers assigned to courses in the timetable
6. THE Publish_Notifier SHALL send a notification to the HOD of the department
7. THE Timetable_System SHALL display a success message "Timetable published successfully. Notifications sent to [N] teachers and HOD"
8. THE Audit_Logger SHALL record the publish event with timestamp, user ID, section ID, and recipient count

### Requirement 17: Timetable Unpublishing

**User Story:** As a Coordinator, I want to unpublish a timetable, so that I can make changes after initial publication.

#### Acceptance Criteria

1. WHEN a timetable is published, THE Timetable_System SHALL display an "Unpublish Timetable" button
2. WHEN the Coordinator clicks "Unpublish Timetable", THE Timetable_System SHALL display a confirmation dialog
3. WHEN the Coordinator confirms, THE Timetable_System SHALL set is_published flag to false for all slots in the section
4. THE Timetable_System SHALL display a success message "Timetable unpublished. You can now make changes"
5. THE Audit_Logger SHALL record the unpublish event with timestamp, user ID, and section ID

### Requirement 18: HOD Approval Workflow (Conditional)

**User Story:** As a Coordinator, I want my timetable changes to be reviewed by the HOD when required, so that department oversight is maintained.

#### Acceptance Criteria

1. WHEN a department has autonomy disabled, THE Timetable_System SHALL create a timetable_changes record for each slot creation, modification, or deletion
2. THE Timetable_System SHALL set the change status to "pending" and store old_values and new_values
3. THE Timetable_System SHALL display a badge showing "Pending HOD Approval" on modified slots
4. WHEN the HOD approves a change, THE Timetable_System SHALL apply the change and set status to "approved"
5. WHEN the HOD rejects a change, THE Timetable_System SHALL discard the change and set status to "rejected"
6. THE Timetable_System SHALL display approval status and HOD review notes to the Coordinator
7. THE Audit_Logger SHALL record approval workflow events with reviewer ID, decision, and review notes

### Requirement 19: Audit Trail Logging

**User Story:** As an Administrator, I want all timetable changes logged, so that I can track who made what changes and when.

#### Acceptance Criteria

1. WHEN a slot is created, THE Audit_Logger SHALL insert a record into timetable_changes table with change_type "create"
2. WHEN a slot is modified, THE Audit_Logger SHALL insert a record with change_type "update" and store old_values and new_values as JSON
3. WHEN a slot is deleted, THE Audit_Logger SHALL insert a record with change_type "delete" and store old_values as JSON
4. THE Audit_Logger SHALL record changed_by user ID, timestamp, and timetable_slot_id for all changes
5. THE Audit_Logger SHALL complete logging within 200 milliseconds without blocking the main operation

### Requirement 20: Special Groups Support

**User Story:** As a Coordinator, I want to schedule courses for special groups within a section, so that I can handle elective courses.

#### Acceptance Criteria

1. THE Timetable_System SHALL allow selection of a special group when creating a slot
2. WHEN a special group is selected, THE Conflict_Validator SHALL only check section conflicts for students in that special group
3. THE Grid_Interface SHALL display special group name as a badge on slots assigned to special groups
4. THE Timetable_System SHALL allow multiple slots at the same time for different special groups within the same section

### Requirement 21: Prerequisite Groups Support

**User Story:** As a Coordinator, I want to schedule courses for prerequisite groups, so that I can handle courses with prerequisite requirements.

#### Acceptance Criteria

1. THE Timetable_System SHALL allow selection of a prerequisite group when creating a slot
2. WHEN a prerequisite group is selected, THE Conflict_Validator SHALL only check section conflicts for students in that prerequisite group
3. THE Grid_Interface SHALL display prerequisite group name as a badge on slots assigned to prerequisite groups
4. THE Timetable_System SHALL allow multiple slots at the same time for different prerequisite groups within the same section

### Requirement 22: Timetable Duplication

**User Story:** As a Coordinator, I want to duplicate a timetable from one section to another, so that I can quickly create similar schedules.

#### Acceptance Criteria

1. THE Timetable_System SHALL display a "Duplicate Timetable" button when viewing a section with published slots
2. WHEN the Coordinator clicks "Duplicate Timetable", THE Timetable_System SHALL display a modal with a dropdown of target sections
3. WHEN the Coordinator selects a target section and confirms, THE Timetable_System SHALL copy all slots to the target section
4. THE Timetable_System SHALL set is_published to false for all duplicated slots
5. THE Conflict_Validator SHALL validate all duplicated slots in the target section
6. IF conflicts exist, THE Timetable_System SHALL display a warning with conflict details
7. THE Audit_Logger SHALL record the duplication event with source section, target section, timestamp, and user ID

### Requirement 23: Bulk Slot Deletion

**User Story:** As a Coordinator, I want to delete all slots for a section at once, so that I can start fresh when needed.

#### Acceptance Criteria

1. THE Timetable_System SHALL display a "Clear All Slots" button when viewing a section with slots
2. WHEN the Coordinator clicks "Clear All Slots", THE Timetable_System SHALL display a confirmation dialog with warning
3. WHEN the Coordinator confirms, THE Timetable_System SHALL delete all slots for the selected section
4. THE Timetable_System SHALL update the grid to show all empty cells within 1 second
5. THE Audit_Logger SHALL record the bulk deletion event with section ID, slot count, timestamp, and user ID

### Requirement 24: Teacher Availability Integration

**User Story:** As a Coordinator, I want to see teacher availability when scheduling, so that I don't assign teachers during their unavailable times.

#### Acceptance Criteria

1. WHEN creating or editing a slot, THE Timetable_System SHALL check the teacher_availability table for the assigned teacher
2. IF the teacher has marked the time slot as unavailable, THE Timetable_System SHALL display a warning "Teacher [name] has marked this time as unavailable"
3. THE Timetable_System SHALL allow the Coordinator to proceed despite the warning (soft constraint)
4. THE Timetable_System SHALL display teacher availability status in the course assignment dropdown

### Requirement 25: Friday Afternoon Deprioritization

**User Story:** As a Coordinator, I want the system to deprioritize Friday afternoon slots, so that the auto-generator avoids them when possible.

#### Acceptance Criteria

1. WHEN the Auto_Generator creates a timetable, THE Auto_Generator SHALL assign lower priority to Friday slots F5, F6, and F7
2. THE Auto_Generator SHALL only use Friday afternoon slots when no other options are available
3. THE Auto_Generator SHALL prefer Monday-Thursday slots and Friday morning slots over Friday afternoon slots

### Requirement 26: Timetable Export

**User Story:** As a Coordinator, I want to export the timetable to PDF, so that I can print and distribute physical copies.

#### Acceptance Criteria

1. THE Timetable_System SHALL display an "Export to PDF" button when viewing a section with slots
2. WHEN the Coordinator clicks "Export to PDF", THE Timetable_System SHALL generate a PDF document with the timetable grid
3. THE Timetable_System SHALL include section name, semester name, and generation date in the PDF header
4. THE Timetable_System SHALL format the PDF for A4 landscape orientation
5. THE Timetable_System SHALL trigger a browser download of the PDF file within 3 seconds

### Requirement 27: Timetable Statistics

**User Story:** As a Coordinator, I want to see timetable statistics, so that I can assess schedule quality and utilization.

#### Acceptance Criteria

1. THE Timetable_System SHALL display a statistics panel showing total scheduled hours, total conflicts, and room utilization percentage
2. THE Timetable_System SHALL calculate and display average daily teaching hours per teacher
3. THE Timetable_System SHALL display the number of unscheduled course assignments
4. THE Timetable_System SHALL update statistics within 1 second of any timetable change

### Requirement 28: Undo/Redo Functionality

**User Story:** As a Coordinator, I want to undo and redo my recent changes, so that I can easily correct mistakes.

#### Acceptance Criteria

1. THE Timetable_System SHALL maintain a history of the last 20 timetable operations
2. THE Timetable_System SHALL display "Undo" and "Redo" buttons in the toolbar
3. WHEN the Coordinator clicks "Undo", THE Timetable_System SHALL revert the last operation and update the grid within 500 milliseconds
4. WHEN the Coordinator clicks "Redo", THE Timetable_System SHALL reapply the last undone operation and update the grid within 500 milliseconds
5. THE Timetable_System SHALL disable the "Undo" button when no operations can be undone
6. THE Timetable_System SHALL disable the "Redo" button when no operations can be redone

### Requirement 29: Responsive Mobile View

**User Story:** As a Coordinator, I want to view and edit timetables on mobile devices, so that I can work from anywhere.

#### Acceptance Criteria

1. THE Grid_Interface SHALL display in a horizontally scrollable container on screens smaller than 768px width
2. THE Grid_Interface SHALL maintain cell sizes and readability on mobile devices
3. THE Timetable_System SHALL display filter controls in a stacked vertical layout on mobile devices
4. THE Timetable_System SHALL display modals in full-screen mode on mobile devices
5. THE Grid_Interface SHALL support touch gestures for scrolling and cell selection

### Requirement 30: Performance Requirements

**User Story:** As a Coordinator, I want the timetable interface to be fast and responsive, so that I can work efficiently.

#### Acceptance Criteria

1. THE Timetable_System SHALL load and display a timetable with up to 50 slots within 2 seconds
2. THE Conflict_Validator SHALL complete all validation checks within 1 second
3. THE Heatmap_Generator SHALL update the conflict heatmap within 2 seconds
4. THE Grid_Interface SHALL respond to user interactions within 100 milliseconds
5. THE Timetable_System SHALL handle concurrent editing by multiple coordinators without data loss

## Non-Functional Requirements

### NFR-1: Usability
THE Timetable_System SHALL provide clear visual feedback for all user actions within 200 milliseconds.

### NFR-2: Reliability
THE Timetable_System SHALL maintain data consistency even when multiple coordinators edit different sections simultaneously.

### NFR-3: Security
THE Timetable_System SHALL enforce role-based access control ensuring only coordinators can create and edit timetables.

### NFR-4: Scalability
THE Timetable_System SHALL support departments with up to 100 sections and 500 course assignments without performance degradation.

### NFR-5: Maintainability
THE Timetable_System SHALL follow the existing React component patterns and Tailwind CSS styling conventions used in the codebase.

### NFR-6: Accessibility
THE Grid_Interface SHALL support keyboard navigation for all timetable operations.

### NFR-7: Real-Time Performance
THE Conflict_Validator SHALL complete validation and update the UI within 2 seconds as specified in the SRS document.

## Property-Based Testing Guidance

### Parser/Serializer Requirements

**Requirement 31: Timetable Data Serialization**

**User Story:** As a developer, I want to serialize and deserialize timetable data, so that I can store and retrieve schedules reliably.

#### Acceptance Criteria

1. THE Timetable_System SHALL serialize timetable slot data to JSON format for storage in the database
2. THE Timetable_System SHALL deserialize JSON data from the database into timetable slot objects
3. THE Timetable_System SHALL include a pretty printer that formats timetable data for export
4. FOR ALL valid timetable slot objects, serializing then deserializing SHALL produce an equivalent object (round-trip property)

### Correctness Properties for Property-Based Testing

#### Invariant Properties

1. **Slot Duration Invariant**: For all slots, `end_slot >= start_slot` must hold
2. **Day Validity Invariant**: For all slots, `day` must be one of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
3. **Slot Range Invariant**: For all slots, `1 <= start_slot <= 9` and `1 <= end_slot <= 9` must hold
4. **Published State Invariant**: For all sections, if any slot has `is_published = true`, all slots in that section must have `is_published = true`

#### Metamorphic Properties

1. **Conflict Count Property**: For any timetable, `count(conflicts) >= 0` and adding a valid slot SHALL NOT increase conflict count
2. **Slot Count Property**: For any section, `count(slots_after_add) = count(slots_before_add) + 1` after adding a slot
3. **Deletion Property**: For any section, `count(slots_after_delete) = count(slots_before_delete) - 1` after deleting a slot

#### Idempotence Properties

1. **Validation Idempotence**: Running validation twice on the same slot SHALL return identical results
2. **Publish Idempotence**: Publishing an already published timetable SHALL have no effect
3. **Heatmap Idempotence**: Generating the heatmap twice without changes SHALL produce identical results

#### Model-Based Properties

1. **Conflict Detection Accuracy**: Compare conflict detection results against a simple brute-force checker
2. **Slot Overlap Detection**: Compare slot overlap logic against a reference implementation using interval arithmetic

#### Error Condition Properties

1. **Invalid Slot Rejection**: Slots with `end_slot < start_slot` SHALL be rejected
2. **Jumma Break Rejection**: Slots overlapping Friday slots 5-6 SHALL be rejected
3. **Invalid Day Rejection**: Slots with invalid day names SHALL be rejected
4. **Negative Slot Numbers**: Slots with negative or zero slot numbers SHALL be rejected

### Integration Test Guidance

The following should use integration tests with 1-3 representative examples rather than property-based tests:

1. **Database Persistence**: Verify slots are correctly saved to and retrieved from Supabase
2. **Notification Sending**: Verify publish notifications are sent to teachers and HOD
3. **Audit Logging**: Verify changes are recorded in timetable_changes table
4. **Auto-Generator API**: Verify Python Genetic Algorithm API integration with 2-3 sample requests
5. **HOD Approval Workflow**: Verify approval/rejection flow with sample change records

---

**Document Status**: Initial Draft  
**Created**: 2025-01-30  
**Author**: Kiro AI Assistant  
**Review Status**: Pending User Review
