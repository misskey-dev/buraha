# Buraha

**B**l**ur**"Yet **A**nother"**Ha**sh &mdash; A performance enhanced version of the BlurHash decoder.

[In-browser Benchmark is available](https://misskey-dev.github.io/buraha/)

## Usage

The API is provided only for decoding on the browser.
You can use BlurHash's library to encode it.

### Installation

```bash
npm install buraha
```

### API

```typescript
export function render(source: string, target: HTMLCanvasElement | OffscreenCanvas, punch?: number): void;
```
