import { apiRequest } from "./api";


/* ====================================================== */
/* LOGIN */
/* ====================================================== */

export async function loginUser(credentials) {
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      inviteCode: data.user.organizationCode || data.user.inviteCode,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}

/* ====================================================== */
/* GOOGLE LOGIN */
/* ====================================================== */

export async function loginWithGoogle(credential, role) {
  const data = await apiRequest("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential, role }),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      inviteCode: data.user.organizationCode || data.user.inviteCode,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}

/* ====================================================== */
/* GITHUB LOGIN */
/* ====================================================== */

export async function loginWithGithub(code, role) {
  const data = await apiRequest("/auth/github", {
    method: "POST",
    body: JSON.stringify({ code, role }),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      inviteCode: data.user.organizationCode || data.user.inviteCode,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}

/* ====================================================== */
/* DISCORD LOGIN */
/* ====================================================== */

export async function loginWithDiscord(code, role, redirectUri) {
  const data = await apiRequest("/auth/discord", {
    method: "POST",
    body: JSON.stringify({ code, role, redirectUri }),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      inviteCode: data.user.organizationCode || data.user.inviteCode,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}

/* ====================================================== */
/* PASSWORD RESET */
/* ====================================================== */

export async function requestPasswordReset(email) {
  return apiRequest("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function validatePasswordResetToken(token) {
  return apiRequest(`/auth/reset-password/validate?token=${encodeURIComponent(token)}`, {
    method: "GET",
  });
}

export async function resetPassword({ token, password, confirmPassword }) {
  return apiRequest("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password, confirmPassword }),
  });
}

/**
 * Signed-in password change. The server signs out other devices and returns a fresh token
 * for this session, which replaces the old one so the user stays logged in.
 */
export async function changePassword({ currentPassword, newPassword, confirmPassword }) {
  const data = await apiRequest("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  return data;
}

/* ====================================================== */
/* REGISTER ORGANIZATION */
/* ====================================================== */

export async function registerOrganization(organizationData) {
  const payload = {
    email: organizationData.email,
    password: organizationData.password,
    name: organizationData.fullName || organizationData.name,
    ...(organizationData.fullName ? { fullName: organizationData.fullName } : {}),
  };

  const data = await apiRequest("/auth/register/organization", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      inviteCode: data.user.organizationCode || data.user.inviteCode,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}

/* ====================================================== */
/* REGISTER STUDENT */
/* ====================================================== */

export async function registerStudent(studentData) {
  const payload = {
    email: studentData.email,
    password: studentData.password,
    name: studentData.name || studentData.fullName,
    ...(studentData.fullName ? { fullName: studentData.fullName } : {}),
  };

  const data = await apiRequest("/auth/register/student", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (data?.accessToken) {
    localStorage.setItem("codeland_token", data.accessToken);
  }

  if (data?.user) {
    const rawRole = (data.user.role || "").toLowerCase();
    const normalizedUser = {
      ...data.user,
      role: rawRole,
      fullName: data.user.name || data.user.fullName,
    };
    return { ...data, user: normalizedUser };
  }

  return data;
}
