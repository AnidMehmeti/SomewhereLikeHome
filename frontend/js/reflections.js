// The public client has no database credentials or read access.
window.HomeReflections = (() => {
  const endpoint = 'https://slh-reflections-ritk.gracefulmodel1024.chatgpt.site/reflections';
  const available = location.origin === 'https://anidmehmeti.github.io';
  let pending;

  async function save(value, consent) {
    const reflection = value.trim();
    if (!available || !consent || !reflection || reflection.length > 1500) {
      throw new Error('Invalid submission');
    }
    // Reuse the request ID after an interrupted response, never across visits.
    if (pending?.reflection !== reflection) {
      pending = {submission:crypto.randomUUID(), version:1, consent:true, reflection};
    }
    const response = await fetch(endpoint, {
      method:'POST',
      body:JSON.stringify(pending),
      credentials:'omit',
      referrerPolicy:'no-referrer',
      redirect:'error',
      signal:AbortSignal.timeout(12000)
    });
    if (response.status !== 204) throw new Error('Submission not confirmed');
    pending = undefined;
  }

  return {available, save, reset() { pending = undefined; }};
})();
