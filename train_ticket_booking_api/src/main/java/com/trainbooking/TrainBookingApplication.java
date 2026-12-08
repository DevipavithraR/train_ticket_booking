package com.trainbooking;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class TrainBookingApplication {

    public static void main(String[] args) {
        SpringApplication.run(TrainBookingApplication.class, args);
    }
}
