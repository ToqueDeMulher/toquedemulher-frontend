/** Shared validation helpers for product forms (see product-editor.ts for the editor model). */
export type NumberRule = { label: string; required?: boolean; integer?: boolean; min?: number; exclusiveMin?: number; max?: number };

export function numberFieldError(value: string, rule: NumberRule): true | string {
  if (!value.trim()) return rule.required ? `${rule.label} é obrigatório.` : true;
  const number = Number(value);
  if (!Number.isFinite(number)) return `${rule.label} deve ser um número finito.`;
  if (rule.integer && !Number.isInteger(number)) return `${rule.label} deve ser um número inteiro.`;
  if (rule.min !== undefined && number < rule.min) return `${rule.label} deve ser maior ou igual a ${rule.min}.`;
  if (rule.exclusiveMin !== undefined && number <= rule.exclusiveMin) return `${rule.label} deve ser maior que ${rule.exclusiveMin}.`;
  if (rule.max !== undefined && number > rule.max) return `${rule.label} deve ser no máximo ${rule.max}.`;
  return true;
}

export function productImageError(file: File): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Formato de imagem inválido. Use JPG, PNG ou WEBP.";
  if (!file.size) return "Envie uma imagem com conteúdo.";
  return null;
}
