// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LoginForm } from "@/app/(auth)/login/login-form";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signInWithPassword: mocks.signIn } }),
}));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function fillForm() {
  render(<LoginForm />);
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "coach@example.test" } });
  const password = screen.getByLabelText(/Password/) as HTMLInputElement;
  fireEvent.change(password, { target: { value: "example-password" } });
  return password;
}

it("lets the coach show and hide the password without submitting the form", () => {
  const password = fillForm();
  expect(password.type).toBe("password");
  fireEvent.click(screen.getByRole("button", { name: /إظهار كلمة المرور/ }));
  expect(password.type).toBe("text");
  fireEvent.click(screen.getByRole("button", { name: /إخفاء كلمة المرور/ }));
  expect(password.type).toBe("password");
  expect(password.value).toBe("example-password");
  expect(mocks.signIn).not.toHaveBeenCalled();
});

it("shows Arabic guidance for invalid credentials and allows another attempt", async () => {
  mocks.signIn.mockResolvedValueOnce({ error: { code: "invalid_credentials", message: "Invalid login credentials" } });
  fillForm();
  fireEvent.click(screen.getByRole("button", { name: /Enter SESEN/ }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("البريد الإلكتروني أو كلمة المرور غير صحيحة");
  expect(alert.textContent).not.toContain("Invalid login credentials");
  expect(mocks.replace).not.toHaveBeenCalled();
  mocks.signIn.mockResolvedValueOnce({ error: null });
  fireEvent.click(screen.getByRole("button", { name: /Enter SESEN/ }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/overview"));
});
