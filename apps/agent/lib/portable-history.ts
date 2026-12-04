// Lets a session saved under one OpenAI account carry on when its model is asked of another.
//
// Eve keeps every part of a step with the id OpenAI gave it (`fc_…`, `rs_…`, `msg_…`). The OpenAI adapter
// Eve 1.6.1 ships sends some of those back as `item_reference`, which OpenAI looks up in what the asking
// account stored. A thread that began through AI Gateway holds ids from Gateway's account, so its first
// call on an OpenAI key failed with "Item with id 'fc_…' not found". Two things are set here, on the
// model asked of OpenAI directly and on nothing else:
//
//   store: false    The adapter writes a reference only while `store` is on. With it off, every text and
//                   every call of our own tools goes as its content, and reasoning goes as its encrypted
//                   content, which the adapter then asks OpenAI to return with each response. A reasoning
//                   part saved with an id and no encrypted content is left out by the adapter.
//   provider calls  A call the provider ran itself is one the adapter does not send without `store`, and
//                   it sends the result only in OpenAI's own shape. Eve's `web_search` through Gateway was
//                   Parallel's search, run by Gateway, and that is the `fc_…` above. Where the request no
//                   longer offers that tool, the saved call and its saved result go as an ordinary
//                   function call and its output, so the model reads what was searched and what came back.
//
// A provider call this request still offers (the signals specialist's own `web_search`) is left to the
// adapter, and so is one saved without a result.
type Part = Record<string, any>;
type Message = { role: string; content: any; [key: string]: any };

export function portablePrompt(prompt: Message[], offered: ReadonlySet<string>): Message[] {
  return prompt.flatMap((message): Message[] => {
    if (message.role !== 'assistant' || !Array.isArray(message.content)) return [message];
    const parts: Part[] = message.content;
    const answered = new Set(parts.filter((part) => part.type === 'tool-result').map((part) => part.toolCallId));
    const moved = new Set(parts.filter((part) => part.type === 'tool-call' && part.providerExecuted === true && !offered.has(part.toolName) && answered.has(part.toolCallId)).map((part) => part.toolCallId));
    if (!moved.size) return [message];
    // A function call's output is a tool message of its own, so the assistant message ends where one starts.
    const out: Message[] = [];
    let said: Part[] = [];
    let results: Part[] = [];
    const flush = () => {
      if (said.length) out.push({ ...message, content: said });
      if (results.length) out.push({ role: 'tool', content: results });
      [said, results] = [[], []];
    };
    for (const part of parts) {
      if (part.type === 'tool-result' && moved.has(part.toolCallId)) {
        results.push(part);
        continue;
      }
      if (results.length) flush();
      said.push(part.type === 'tool-call' && moved.has(part.toolCallId) ? { ...part, providerExecuted: false } : part);
    }
    flush();
    return out;
  });
}

// The same model, asked the same way, with the two things above applied to each call. Its provider and
// id are kept, so Eve still reads it as OpenAI.
export function portableHistory(model: any) {
  const portable = (options: any) => {
    const offered = new Set<string>((options.tools ?? []).filter((tool: any) => tool.type === 'provider').map((tool: any) => tool.name));
    return { ...options, prompt: portablePrompt(options.prompt, offered), providerOptions: { ...options.providerOptions, openai: { ...options.providerOptions?.openai, store: false } } };
  };
  return {
    specificationVersion: model.specificationVersion,
    provider: model.provider,
    modelId: model.modelId,
    get supportedUrls() {
      return model.supportedUrls;
    },
    doGenerate: (options: any) => model.doGenerate(portable(options)),
    doStream: (options: any) => model.doStream(portable(options)),
  };
}
