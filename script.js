const form = document.querySelector('#response-form');

if (form) {
  const buttons = Array.from(form.querySelectorAll('button[type="submit"]'));
  const status = form.querySelector('#response-status');

  const setStatus = (message, state = 'success') => {
    status.textContent = message;
    status.dataset.state = state;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const choice = event.submitter?.value;
    if (choice !== 'oui' && choice !== 'non') {
      setStatus('Je n’ai pas pu reconnaître ce choix. Tu peux réessayer.', 'error');
      return;
    }

    buttons.forEach((button) => {
      button.disabled = true;
    });
    setStatus('Envoi de ta réponse en cours…', 'pending');

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ choice }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        const error = new Error(result.error || 'delivery_failed');
        error.status = response.status;
        throw error;
      }

      if (choice === 'oui') {
        setStatus('Merci, Maunicette 💗 Tu as dit oui, et mon cœur déborde de bonheur. Je t’aime plus que les mots peuvent le dire, et je suis tellement heureux de commencer cette nouvelle aventure avec toi. Alors, découvrons-nous… doucement, tendrement, un moment à la fois.');
      } else {
        setStatus('Merci, Maunicette, pour ta sincérité. Je t’aime — sincèrement, profondément — et je voulais que tu le saches, sans aucune pression. Je respecte ton choix et je te respecte, toi. Tu resteras toujours précieuse pour moi, et quoi qu’il arrive, je garderai toujours une place tendre pour toi dans mon cœur.');
      }
    } catch (error) {
      let message = 'Ta réponse n’a pas pu être transmise. Tu peux réessayer plus tard, sans aucune obligation.';

      if (error.status === 503 || error.message === 'email_not_configured') {
        message = 'Le service d’envoi n’est pas encore configuré. Ta réponse n’a pas été transmise.';
      } else if (error.status === 429 || error.message === 'rate_limited') {
        message = 'Une réponse vient peut-être d’être envoyée récemment. Aucune nouvelle réponse n’a été transmise; réessaie un peu plus tard si tu le souhaites.';
      }

      setStatus(message, 'error');
      buttons.forEach((button) => {
        button.disabled = false;
      });
    }
  });
}
