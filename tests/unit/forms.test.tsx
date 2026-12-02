import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LoginPage } from "@/features/auth/pages/LoginPage";

const api = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock("@/features/auth/context/auth-context", () => ({
  useAuth: () => ({ login: vi.fn(), isLoggedIn: false, role: "customer" }),
}));
vi.mock("@/features/auth/api/auth-service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/auth/api/auth-service")>(),
  loginRequest: api.login,
}));

describe("account forms", () => {
  it("validates required login fields before contacting the API", async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByLabelText("E-mail", { exact: true })).toBeInvalid();
    expect(api.login).not.toHaveBeenCalled();
  });
  it("preserves credentials and releases loading state after login failure", async () => {
    api.login.mockRejectedValueOnce(new Error("Credenciais inválidas"));
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("E-mail", { exact: true }), { target: { value: "fixture@example.com" } });
    fireEvent.change(screen.getByLabelText("Senha", { exact: true }), { target: { value: "Fixture@123" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(api.login).toHaveBeenCalledWith({ email: "fixture@example.com", password: "Fixture@123" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled());
    expect(screen.getByLabelText("E-mail", { exact: true })).toHaveValue("fixture@example.com");
  });
});
