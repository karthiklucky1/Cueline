//! Finds out how many channels a Mac sound tap really delivers.
//!
//! macOS can report one channel and still deliver two. Believing it would play the sound at half
//! speed; always assuming two would play real mono at double speed. So the samples are counted for a second.

pub struct ChannelCount {
    reported: usize,
    samples: usize,
    started: Option<f64>,
    measured: Option<usize>,
}

const LONG_ENOUGH: f64 = 1.0;
const GIVE_UP: f64 = 6.0;

impl ChannelCount {
    pub fn new() -> Self {
        Self { reported: 0, samples: 0, started: None, measured: None }
    }

    /// `now` is in seconds. Returns the number of channels to use for these samples.
    pub fn count(&mut self, samples: usize, reported: usize, rate: f64, now: f64) -> usize {
        self.reported = reported;
        if let Some(n) = self.measured {
            return n;
        }
        let Some(started) = self.started else {
            self.started = Some(now); // the first samples were collected before this moment
            return self.guess();
        };
        self.samples += samples;
        let passed = now - started;
        if passed >= LONG_ENOUGH {
            let per_moment = self.samples as f64 / passed / rate;
            let whole = per_moment.round();
            if (1.0..=8.0).contains(&whole) && (per_moment - whole).abs() < 0.2 {
                self.measured = Some(whole as usize);
            } else if passed > GIVE_UP {
                self.measured = Some(self.guess());
            }
        }
        self.measured.unwrap_or_else(|| self.guess())
    }

    fn guess(&self) -> usize {
        self.reported.max(2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn after_two_seconds(samples_per_call: usize, reported: usize) -> usize {
        let mut c = ChannelCount::new();
        let mut last = 0;
        for i in 0..200 {
            last = c.count(samples_per_call, reported, 48_000.0, i as f64 * 0.01);
        }
        last
    }

    #[test]
    fn counts_what_really_arrives() {
        assert_eq!(after_two_seconds(480, 1), 1);
        assert_eq!(after_two_seconds(960, 1), 2, "reported one, delivered two");
        assert_eq!(after_two_seconds(960, 2), 2);
    }

    #[test]
    fn unclear_counts_keep_the_guess() {
        assert_eq!(after_two_seconds(720, 1), 2);
    }
}
