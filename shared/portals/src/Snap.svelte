<!--
  A screenshot taken with no dialog, as a phone shows it: the screen flashes,
  and the picture shrinks into the bottom left corner, stays a moment, and
  slides away. Not a control: touches go through it.
-->
<script lang="ts">
  const { frame, ondone }: { frame: string; ondone: () => void } = $props();
</script>

<div class="flash"></div>
<img class="shot" src={frame} alt="" onanimationend={ondone} />

<style>
  .flash,
  .shot {
    position: fixed;
    pointer-events: none;
    z-index: var(--layer-flash);
  }
  .flash {
    inset: 0;
    background: white;
    animation: flash 350ms ease-out forwards;
  }
  .shot {
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: 0;
    transform-origin: 16px calc(100% - 96px);
    box-shadow: var(--ui-shadow-lg);
    animation: shot 2400ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
  }
  /* Still in its corner, then gone. Still an animation: its end calls `ondone`. */
  @media (prefers-reduced-motion: reduce) {
    .shot {
      animation-name: shot-still;
      animation-timing-function: linear;
    }
  }
  @keyframes shot-still {
    0%,
    80% {
      transform: scale(0.28);
      border-radius: 40px;
      outline: 10px solid white;
      opacity: 1;
    }
    100% {
      transform: scale(0.28);
      border-radius: 40px;
      outline: 10px solid white;
      opacity: 0;
    }
  }
  @keyframes flash {
    from {
      opacity: 0.85;
    }
    to {
      opacity: 0;
    }
  }
  @keyframes shot {
    0% {
      transform: scale(1);
      border-radius: 0;
      outline: 0 solid white;
    }
    25% {
      transform: scale(0.28);
      border-radius: 40px;
      outline: 10px solid white;
    }
    80% {
      transform: scale(0.28);
      border-radius: 40px;
      outline: 10px solid white;
      opacity: 1;
    }
    100% {
      transform: translateX(-120%) scale(0.28);
      border-radius: 40px;
      outline: 10px solid white;
      opacity: 0;
    }
  }
</style>
