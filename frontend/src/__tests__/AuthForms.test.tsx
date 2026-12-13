import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { LoginForm, SignupForm } from "@/components/AuthForms";
import { makeStore } from "@/store";
import { api, ApiError } from "@/lib/api";

const replace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams("next=/dashboard/chat"),
}));
jest.mock("react-hot-toast", () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, api: { login: jest.fn(), signup: jest.fn() } };
});

const wrap = (ui: React.ReactElement) => render(<Provider store={makeStore()}>{ui}</Provider>);
const user = { id: "1", email: "a@b.co", full_name: "Ada", role: "user", created_at: "2026-01-01T00:00:00Z" };

beforeEach(() => jest.clearAllMocks());

describe("LoginForm", () => {
  it("shows field errors and does not call the API when empty", async () => {
    wrap(<LoginForm />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email address")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
  });

  it("signs in and follows a safe ?next= path", async () => {
    (api.login as jest.Mock).mockResolvedValue(user);
    wrap(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email address"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "Passw0rd1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard/chat"));
    expect(api.login).toHaveBeenCalledWith({ email: "a@b.co", password: "Passw0rd1" });
  });

  it("shows a readable message for wrong credentials and for rate limiting", async () => {
    (api.login as jest.Mock).mockRejectedValueOnce(new ApiError(401, "invalid_credentials", "Incorrect email or password."));
    wrap(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email address"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");

    (api.login as jest.Mock).mockRejectedValueOnce(new ApiError(429, "rate_limited", "Too many requests", undefined, 42));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Try again in 42 seconds"));
  });
});

describe("SignupForm", () => {
  it("validates password rules and confirmation client-side", async () => {
    wrap(<SignupForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email address"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.type(screen.getByLabelText("Repeat password"), "other");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Use at least 8 characters")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    expect(api.signup).not.toHaveBeenCalled();
  });

  it("maps a duplicate-email response onto the email field", async () => {
    (api.signup as jest.Mock).mockRejectedValue(new ApiError(409, "email_taken", "exists"));
    wrap(<SignupForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email address"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "Passw0rd1");
    await userEvent.type(screen.getByLabelText("Repeat password"), "Passw0rd1");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/already exists/)).toBeInTheDocument();
  });
});
