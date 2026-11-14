import { apiRequest } from "./api";

/**
 * The students who joined the signed-in organization, with their dashboard figures.
 * Endpoint: GET /organization/students
 */
export async function getOrganizationStudents() {
  try {
    const data = await apiRequest("/organization/students", {
      method: "GET",
    });

    return Array.isArray(data?.students) ? data.students : [];
  } catch (error) {
    console.error("Error fetching organization students:", error);
    return [];
  }
}

/**
 * Sends an encouraging cheer message from the organization to one of its students.
 * Endpoint: POST /organization/cheers
 */
export async function sendStudentCheer(studentId, message) {
  return await apiRequest("/organization/cheers", {
    method: "POST",
    body: JSON.stringify({ studentId, message }),
  });
}

/**
 * Updates the weekly study goal hours of one of the organization's students.
 * Endpoint: PATCH /organization/students/:studentId/goal
 */
export async function updateStudentWeeklyGoal(studentId, weeklyGoalHours) {
  return await apiRequest(`/organization/students/${studentId}/goal`, {
    method: "PATCH",
    body: JSON.stringify({ weeklyGoalHours }),
  });
}

/**
 * Removes one of the organization's students from it (their progress stays with them).
 * Endpoint: DELETE /organization/students/:studentId
 */
export async function removeStudentFromOrganization(studentId) {
  return await apiRequest(`/organization/students/${studentId}`, {
    method: "DELETE",
  });
}
