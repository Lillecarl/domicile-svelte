<!-- An on/off switch: a checkbox drawn as a sliding knob, read as a switch. -->
<script lang="ts">
  const {
    checked,
    label,
    onchange,
    disabled = false,
  }: { checked: boolean; label: string; onchange: () => void; disabled?: boolean } = $props();
</script>

<label class="switch">
  <input type="checkbox" role="switch" aria-label={label} {checked} {disabled} {onchange} />
  <span class="slider" aria-hidden="true"></span>
</label>

<style>
  .switch {
    position: relative;
    display: inline-block;
    flex: none;
    width: 34px;
    height: 18px;
  }

  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  input:disabled {
    cursor: default;
  }

  .slider {
    position: absolute;
    inset: 0;
    border-radius: 9px;
    background: var(--ui-border-normal);
    pointer-events: none;
    transition: background 120ms;
  }

  .slider::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ui-global-normal-foreground);
    transition: translate 120ms;
  }

  input:checked + .slider {
    background: var(--ui-accent-normal);
  }

  input:checked + .slider::after {
    translate: 16px 0;
  }

  input:disabled + .slider {
    opacity: 0.5;
  }

  input:focus-visible + .slider {
    outline: 2px solid var(--ui-accent-normal);
  }
</style>
