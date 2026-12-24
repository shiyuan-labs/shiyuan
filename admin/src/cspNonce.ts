const metaNonce = document.querySelector('meta[name="csp-nonce"]')?.getAttribute('content') ?? '';
export const cspNonce = metaNonce || undefined;

if (metaNonce) {
  const originalAppendChild = Element.prototype.appendChild;
  Element.prototype.appendChild = function <T extends Node>(node: T): T {
    if (node instanceof HTMLStyleElement && !node.nonce) {
      node.nonce = metaNonce;
    }
    return originalAppendChild.call(this, node) as T;
  };

  const originalInsertBefore = Element.prototype.insertBefore;
  Element.prototype.insertBefore = function <T extends Node>(node: T, child: Node | null): T {
    if (node instanceof HTMLStyleElement && !node.nonce) {
      node.nonce = metaNonce;
    }
    return originalInsertBefore.call(this, node, child) as T;
  };
}
