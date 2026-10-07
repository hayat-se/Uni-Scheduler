# Fix Department Relationships

## Problem
HODs and Coordinators are not showing up in the Admin Departments page and HOD is not receiving notifications because the `departments` table is not properly linked to the `users` table.

### Root Cause
When users are approved as HOD or Coordinator:
- Their `department_id` is set in the `users` table ✅
- BUT the reverse relationship (`hod_id` or `coordinator_id` in `departments` table) is NOT set ❌

This causes:
- Admin Departments page shows "Not assigned" for HOD and Coordinator
- HOD Settings page shows "No coordinator assigned"
- HOD doesn't receive notifications when timetable is published

## Solution

### 1. Fixed Approval Logic
Updated `src/pages/admin/ApprovalsPage.jsx`:
- When approving a HOD → Also update `departments.hod_id`
- When approving a Coordinator → Also update `departments.coordinator_id`
- When deactivating → Clear the department relationship

### 2. Database Fix Script
Run this SQL in Supabase SQL Editor to fix existing data:

```sql
-- Fix HOD relationships
-- Link HODs to their departments
UPDATE departments d
SET hod_id = u.id
FROM users u
WHERE u.department_id = d.id
  AND u.role = 'hod'
  AND u.is_active = true
  AND d.hod_id IS NULL;

-- Fix Coordinator relationships
-- Link Coordinators to their departments
UPDATE departments d
SET coordinator_id = u.id
FROM users u
WHERE u.department_id = d.id
  AND u.role = 'coordinator'
  AND u.is_active = true
  AND d.coordinator_id IS NULL;

-- Verify the fix
SELECT 
  d.name as department,
  d.short_code,
  h.full_name as hod_name,
  c.full_name as coordinator_name
FROM departments d
LEFT JOIN users h ON d.hod_id = h.id
LEFT JOIN users c ON d.coordinator_id = c.id
ORDER BY d.name;
```

## Testing Steps

### 1. Run the SQL Fix
1. Go to Supabase Dashboard → SQL Editor
2. Run the SQL script above
3. Verify the output shows HODs and Coordinators linked

### 2. Test Admin View
1. Login as Admin
2. Go to Departments page
3. Should now see HOD and Coordinator names (not "Not assigned")

### 3. Test HOD View
1. Login as HOD
2. Go to Settings page
3. Should now see Coordinator information

### 4. Test Notifications
1. Login as Coordinator
2. Create and publish a timetable
3. Login as HOD
4. Should receive notification
5. Click notification → Should see the timetable

### 5. Test New Approvals
1. Register a new HOD or Coordinator
2. Login as Admin
3. Approve the user
4. Check Departments page → Should show the new user immediately

## Files Modified
- `src/pages/admin/ApprovalsPage.jsx` - Fixed approval and deactivation logic

## Database Schema
The relationship works like this:

```
users table:
- id (primary key)
- department_id (foreign key → departments.id)
- role ('hod' | 'coordinator' | 'teacher')

departments table:
- id (primary key)
- hod_id (foreign key → users.id) ← This was not being set!
- coordinator_id (foreign key → users.id) ← This was not being set!
```

Both relationships need to be maintained:
- `users.department_id` → Which department the user belongs to
- `departments.hod_id` → Who is the HOD of this department
- `departments.coordinator_id` → Who is the Coordinator of this department

## Notes
- The fix is backward compatible
- Existing users will be linked after running the SQL script
- New users will be linked automatically when approved
- Deactivating a user will remove them from the department
