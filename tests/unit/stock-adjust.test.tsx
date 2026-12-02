import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StockAdjustDialog } from "@/features/admin/components/StockAdjustDialog";

const product = { id: "p1", name: "Batom", stock_quantity: 5 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function api(adjust: () => Response) {
  const bodies: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, init) => {
    const path = String(url);
    if (path.includes("/stock/movements")) {
      return json([{ id: "m1", movement_type: "OUT", quantity: -1, reason: "Pedido #12", order_id: "o", created_at: "2026-12-01T12:00:00Z" }]);
    }
    if (path.endsWith("/stock/adjustments")) { bodies.push(JSON.parse(String(init?.body))); return adjust(); }
    throw new Error(`Unexpected request: ${path}`);
  }));
  return bodies;
}

describe("stock adjustment dialog", () => {
  it("removes units against the balance on screen and reports the confirmed balance", async () => {
    const bodies = api(() => json({ product_id: "p1", previous_quantity: 5, quantity: 3, difference: -2, changed: true, updated_at: "" }));
    const onAdjusted = vi.fn();
    const onClose = vi.fn();
    render(<StockAdjustDialog product={product} onClose={onClose} onAdjusted={onAdjusted} />);
    expect(await screen.findByText("Pedido #12")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /Saída/ }));
    fireEvent.change(screen.getByLabelText(/Quantidade/), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Avaria ou perda" } });
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: "frasco quebrado" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar ajuste" }));
    await waitFor(() => expect(onAdjusted).toHaveBeenCalledWith("p1", 3));
    expect(bodies).toEqual([{ quantity: 3, expected_quantity: 5, reason: "Avaria ou perda: frasco quebrado" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("blocks removing more than the balance", async () => {
    const bodies = api(() => json({}));
    render(<StockAdjustDialog product={product} onClose={vi.fn()} onAdjusted={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: /Saída/ }));
    fireEvent.change(screen.getByLabelText(/Quantidade/), { target: { value: "9" } });
    expect(screen.getByText(/Não é possível retirar mais que o saldo atual \(5\)/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirmar ajuste" })).toBeDisabled();
    expect(bodies).toHaveLength(0);
  });

  it("shows a concurrent change next to the field, adopts the live balance and saves nothing", async () => {
    api(() => json({ detail: { message: "O estoque mudou", current_quantity: 2 } }, 409));
    const onAdjusted = vi.fn();
    const onClose = vi.fn();
    render(<StockAdjustDialog product={product} onClose={onClose} onAdjusted={onAdjusted} />);
    fireEvent.change(screen.getByLabelText(/Quantidade/), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar ajuste" }));
    expect(await screen.findByText(/O saldo mudou para 2 enquanto você editava/)).toBeVisible();
    expect(screen.getByLabelText(/Quantidade/)).toHaveAttribute("aria-invalid", "true");
    expect(onAdjusted).toHaveBeenCalledWith("p1", 2);
    expect(onClose).not.toHaveBeenCalled();
  });
});
