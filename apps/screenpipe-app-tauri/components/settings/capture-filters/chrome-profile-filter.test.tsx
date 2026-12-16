// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { ChromeProfileFilter } from "./chrome-profile-filter";

it("adds and removes a scoped exclusion without changing other rules", () => {
	const initial = { ignored: ["Slack"], included: ["Mail"] };
	function Host() {
		const [rules, setRules] = useState(initial);
		return <><ChromeProfileFilter rules={rules} onChange={setRules} />
			<output>{JSON.stringify(rules)}</output></>;
	}
	render(<Host />);
	const input = screen.getByLabelText("Skip Chrome profiles");
	const submit = screen.getByRole("button", { name: "Skip profile" });
	fireEvent.change(input, { target: { value: "  Personal  " } });
	fireEvent.click(submit);
	expect(screen.getByRole("status").textContent).toContain("Google Chrome::profile=Personal");
	fireEvent.change(input, { target: { value: "personal" } });
	expect((submit as HTMLButtonElement).disabled).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Remove Personal" }));
	expect(screen.getByRole("status").textContent).toBe(JSON.stringify(initial));
});
